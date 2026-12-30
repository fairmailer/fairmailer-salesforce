import {
  FAIRMAILER_MAX_BODY_BYTES,
  compileEmailHtml,
  extractVariables,
  isValidSlug,
  utf8ByteLength,
} from '../compiler/compileEmail';
import type { SelectedTarget } from '../components/EmailCanvas';
import { TOKEN_RE, fieldLabel } from '../data/fieldLabels';
import type { EmailBlock, EmailDocument, FieldRule, MergeFieldOption } from '../types/template';
import { SAMPLE_ADDRESS, SAMPLE_LINK } from './companyDetails';

export type PanelTab = 'block' | 'look' | 'data';
export interface Check {
  text: string;
  ok?: boolean;
  /** Publishing waits until this is fixed. */
  blocks?: boolean;
  fix?: { select?: SelectedTarget; tab: PanelTab };
}
export interface Draft {
  slug: string;
  subject: string;
  preheader: string;
  targetObject: string;
  doc: EmailDocument;
}

const LINK = /^((https?:\/\/|mailto:|tel:)\S+|\{\{\{?\s*[\w.-]+\s*\}?\}\}\S*)$/i;
const ITEM_OBJECTS = ['Order', 'Quote', 'Opportunity'];

function placed(doc: EmailDocument): { block: EmailBlock; select: SelectedTarget }[] {
  return doc.blocks.flatMap((block) => [
    { block, select: { blockId: block.id } },
    ...(block.type === 'columns'
      ? (['left', 'right'] as const).flatMap((side) =>
          (side === 'left' ? block.leftBlocks : block.rightBlocks).map((child) => ({
            block: child as EmailBlock,
            select: { blockId: block.id, columnSide: side, childId: child.id },
          })),
        )
      : []),
  ]);
}

export function draftVariables({ subject, preheader, doc }: Pick<Draft, 'subject' | 'preheader' | 'doc'>): string[] {
  return extractVariables(subject, preheader, compileEmailHtml(doc, { preheader }), doc.customText ?? '');
}

/** What Salesforce stores for sending: rules for fields in use, and whether the email lists products. */
export function sendRules(doc: EmailDocument, variables: string[]): Record<string, FieldRule> {
  const out: Record<string, FieldRule> = {};
  for (const name of variables) {
    const { fallback = '', required } = doc.fields?.[name] ?? {};
    if (required) out[name] = { required };
    else if (fallback.trim()) out[name] = { fallback: fallback.trim() };
  }
  if (placed(doc).some(({ block }) => block.type === 'items')) out.line_items = {};
  return out;
}

export type Scene = 'Sample data' | 'Long values' | 'Missing values';
export const SCENES: Scene[] = ['Sample data', 'Long values', 'Missing values'];

/** The values a preview shows. An empty field gets its fallback, as it does when sending. */
export function sceneValues(
  scene: Scene,
  variables: string[],
  samples: Record<string, string>,
  rules: Record<string, FieldRule> = {},
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of variables) {
    const sample = samples[name] ?? '';
    const { fallback = '', required } = rules[name] ?? {};
    if (scene === 'Missing values' && !required) out[name] = fallback;
    else if (scene === 'Long values' && /[a-z]/i.test(sample) && !LINK.test(sample)) out[name] = `${sample} ${sample} ${sample}`;
    else out[name] = sample || fallback;
  }
  return out;
}
/** Fields without a value arrive as nothing, so a preview must not show their tag. */
export const dropTokens = (text: string) => text.replace(TOKEN_RE, '');

const named = (names: string[]) => names.map((n) => `“${n}”`).join(', ');

export function review(draft: Draft, fields: MergeFieldOption[] = []): Check[] {
  const { doc, subject, preheader, targetObject, slug } = draft;
  const out: Check[] = [];
  const inbox: Check['fix'] = { select: { blockId: 'inbox' }, tab: 'block' };
  const settings: Check['fix'] = { tab: 'block' };
  const add = (bad: string | false | undefined, good: string, fix?: Check['fix'], blocks?: boolean) => {
    if (bad) out.push({ text: bad, fix, blocks });
    else if (good) out.push({ text: good, ok: true });
  };
  const all = placed(doc);
  const label = (name: string) => fieldLabel(name, fields);

  add(!isValidSlug(slug) && 'The template ID needs lowercase letters, numbers, - or _.', '', settings, true);
  add(!subject.trim() && 'Write a subject.', 'Subject is written', inbox, true);
  add(!preheader.trim() && 'Write the preview text people see next to the subject.', 'Preview text is written', inbox);

  const buttons = all.filter(({ block }) => block.type === 'button');
  const broken = buttons.find(({ block }) => block.type === 'button' && !LINK.test(block.url.trim()));
  if (broken?.block.type === 'button') add(`The “${broken.block.label || 'Button'}” button has no working link.`, '', { select: broken.select, tab: 'block' });
  const sample = all.find(
    ({ block: b }) =>
      (b.type === 'button' && SAMPLE_LINK.test(b.url)) ||
      (b.type === 'image' && SAMPLE_LINK.test(b.href)) ||
      (b.type === 'footer' && b.linkLabel && SAMPLE_LINK.test(b.linkUrl)),
  );
  if (sample) {
    const b = sample.block;
    const what = b.type === 'button' ? `The “${b.label}” button` : b.type === 'footer' ? `“${b.linkLabel}” in the footer` : 'A picture';
    add(`${what} still opens a sample link.`, '', { select: sample.select, tab: 'block' });
  }
  if (buttons.length && !broken && !sample) add(false, 'Every link opens your own page');

  const images = all.filter(({ block }) => block.type === 'image');
  const image = images.find(({ block }) => block.type === 'image' && (!block.src.trim() || !block.alt.trim()));
  if (images.length)
    add(
      image?.block.type === 'image' && (image.block.src.trim() ? 'A picture needs a description.' : 'A picture has no address.'),
      'Pictures have descriptions',
      image && { select: image.select, tab: 'block' },
    );

  const footer = all.find(({ block }) => block.type === 'footer');
  if (footer?.block.type === 'footer')
    add(
      !footer.block.address.trim()
        ? 'The footer has no postal address. Marketing emails need one.'
        : footer.block.address === SAMPLE_ADDRESS && 'The footer still shows a sample postal address.',
      'Postal address is in the footer',
      { select: footer.select, tab: 'block' },
    );

  const variables = draftVariables(draft);
  const foreign = variables.filter((v) => v.includes('.') && targetObject && !v.startsWith(`${targetObject}.`));
  add(
    foreign.length > 0 && `${named(foreign.map(label))} ${foreign.length > 1 ? 'do' : 'does'} not come from ${targetObject}, so ${foreign.length > 1 ? 'they arrive' : 'it arrives'} empty.`,
    '',
    { tab: 'data' },
  );
  const gaps = variables.filter((v) => !foreign.includes(v) && !doc.fields?.[v]?.required && !doc.fields?.[v]?.fallback?.trim());
  if (variables.length)
    add(
      gaps.length > 0 && `${named(gaps.map(label))} ${gaps.length > 1 ? 'leave gaps' : 'leaves a gap'} when empty.`,
      foreign.length ? '' : 'No gaps when a field is empty',
      { tab: 'data' },
    );

  const items = all.find(({ block }) => block.type === 'items');
  if (items)
    add(
      !ITEM_OBJECTS.includes(targetObject) && 'A product list needs an Order, Quote or Opportunity email.',
      'Products come from the record',
      settings,
      true,
    );
  add(
    utf8ByteLength(compileEmailHtml(doc, { preheader })) > FAIRMAILER_MAX_BODY_BYTES &&
      `This email is over ${FAIRMAILER_MAX_BODY_BYTES / 1024} KB. Shorten it.`,
    '',
    undefined,
    true,
  );
  return out;
}
