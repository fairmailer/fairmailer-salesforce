import type { TemplateSource } from '../types/template';

export interface ConvertedTemplate {
  name: string;
  subject: string;
  preheader: string;
  targetObject: string;
  /** Empty when the source has plain text only. */
  html: string;
  text: string;
  /** What a person should check before the first send. */
  notes: string[];
}
interface Company {
  company: string;
  footer: string;
}

const STANDARD = ['Contact', 'Lead', 'Account', 'Opportunity', 'Case', 'Order', 'Contract', 'Quote', 'CampaignMember', 'User'];
/** An email about a case also mentions its contact, so the more specific object wins. */
const PRIORITY = ['Case', 'Quote', 'Order', 'Contract', 'Opportunity', 'CampaignMember', 'Contact', 'Lead', 'Account'];
/** Related records that FairMailer reads through the main record. */
const PARENTS: Record<string, string[]> = {
  Account: ['Contact', 'Opportunity', 'Case', 'Order', 'Contract'],
  Contact: ['Case', 'CampaignMember', 'Quote'],
  Opportunity: ['Quote'],
  Lead: ['CampaignMember'],
  Owner: ['Contact', 'Lead', 'Account', 'Opportunity', 'Case', 'Order', 'Contract'],
};
const MAILCHIMP: Record<string, string> = {
  FNAME: 'Contact.FirstName',
  LNAME: 'Contact.LastName',
  EMAIL: 'Contact.Email',
  PHONE: 'Contact.Phone',
  COMPANY: 'Contact.Account.Name',
};
const NAME = '[A-Za-z][A-Za-z0-9_]*(?:\\.[A-Za-z][A-Za-z0-9_]*)+';
const TOKENS = new RegExp(
  [
    `\\{!\\s*(?:NullValue|BLANKVALUE|HTMLENCODE)?\\(?\\s*(${NAME})[^{}]*\\}`,
    `\\{\\{\\{?\\s*(${NAME})\\s*\\}?\\}\\}`,
    `\\*\\|([^|*]+)\\|\\*`,
  ].join('|'),
  'gi',
);

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Keeps the styles and the body of a full page, because Studio adds its own page around them. */
function inner(html: string): string {
  const styles = [...html.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)].map((m) => m[0]);
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1];
  const kept = body ?? html.replace(/<head\b[\s\S]*?<\/head>/i, '').replace(/<!doctype[^>]*>|<\/?(html|body)\b[^>]*>/gi, '');
  return [...(body === undefined && !/<head\b/i.test(html) ? [] : styles.filter((s) => !kept.includes(s))), kept]
    .join('\n')
    // Classic letterhead templates wrap each section in CDATA, which email apps would show or drop.
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<!--(?!\[if|<!\[endif)[\s\S]*?-->/g, '')
    .replace(/\s(?:mc:[a-z]+|data-mc-[a-z-]+)="[^"]*"/gi, '')
    .trim();
}

function pickObject(source: TemplateSource, content: string): string {
  if (source.object && source.object !== 'User') return source.object;
  const used = new Set<string>();
  for (const m of content.matchAll(TOKENS)) {
    if (m[3]) {
      if (MAILCHIMP[m[3].trim().toUpperCase()]) used.add('Contact');
      continue;
    }
    const root = (m[1] || m[2]).split('.')[0];
    used.add(root.toLowerCase() === 'recipient' ? 'Contact' : STANDARD.find((o) => o.toLowerCase() === root.toLowerCase()) || root);
  }
  const custom = [...used].find((o) => /__c$/i.test(o));
  return custom || PRIORITY.find((o) => used.has(o)) || 'Contact';
}

export function convertTemplate(source: TemplateSource, brand: Company): ConvertedTemplate {
  const page = source.html || '';
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(page)?.[1].trim() || '';
  const subject = (source.subject || title || source.name).replace(/\s+/g, ' ').trim();
  const text = source.text || '';
  const target = pickObject(source, `${subject}\n${page || text}`);
  const manual = new Set<string>();
  let unsubscribe = false;
  let conditions = false;

  const field = (path: string): string => {
    const [first, ...rest] = path.split('.');
    const lower = first.toLowerCase();
    if (lower === 'organization' && /^name$/i.test(rest[0]) && brand.company) return brand.company;
    const root =
      lower === 'recipient'
        ? target === 'Lead' ? 'Lead' : 'Contact'
        : lower === 'relatedto' ? target : STANDARD.find((o) => o.toLowerCase() === lower) || first;
    const own = root.toLowerCase() === target.toLowerCase();
    const parent = !own && PARENTS[root]?.includes(target);
    const next = `{{${own ? '' : parent ? `${target}.` : ''}${own ? target : root}.${rest.join('.')}}}`;
    if (!own && !parent) manual.add(path);
    return next;
  };
  const mailchimp = (raw: string): string => {
    const tag = raw.trim().toUpperCase();
    if (MAILCHIMP[tag]) return field(MAILCHIMP[tag]);
    if (tag === 'CURRENT_YEAR') return String(new Date().getFullYear());
    if (tag === 'MC:SUBJECT') return subject;
    if (/^(MC_PREVIEW_TEXT|REWARDS|MC:TOC.*)$/.test(tag)) return '';
    if (/^(LIST:COMPANY|LIST:NAME)$/.test(tag) && brand.company) return brand.company;
    if (/ADDRESS/.test(tag) && brand.footer) return brand.footer;
    if (/^(IF|IFNOT|ELSE|ELSEIF|END|INTERESTED|GROUP)\b/.test(tag)) {
      conditions = true;
      return '';
    }
    manual.add(`*|${raw}|*`);
    return `*|${raw}|*`;
  };
  const convert = (value: string) => value.replace(TOKENS, (_, classic, lightning, tag) => (tag ? mailchimp(tag) : field(classic || lightning)));

  // These links only work inside Mailchimp.
  const links = /<a\b[^>]*\*\|(UNSUB|UPDATE_PROFILE|ARCHIVE|FORWARD|ABUSE_EMAIL|LIST:SUBSCRIBE)[^|]*\|\*[^>]*>[\s\S]*?<\/a>/gi;
  const html = convert(
    inner(page).replace(links, (_, kind) => {
      if (/UNSUB/i.test(kind)) unsubscribe = true;
      return '';
    }),
  );
  const plain = html ? '' : convert(text).trim();
  const finalSubject = unescape(convert(subject)).slice(0, 255);
  const preheader = /<(?:div|span)\b[^>]*display:\s*none[^>]*>([^<]{4,150})</i.exec(page)?.[1].trim() || '';
  const left = [...new Set([...`${subject}\n${page || text}`.matchAll(/\{![^{}]*\}/g)].map((m) => m[0]))].filter((raw) => !raw.match(TOKENS));
  left.forEach((raw) => manual.add(raw));

  const notes = [
    manual.size ? `Replace by hand: ${[...manual].slice(0, 8).join(', ')}${manual.size > 8 ? ` and ${manual.size - 8} more` : ''}.` : '',
    conditions ? 'Conditional sections now always show. Remove the ones you do not need.' : '',
    unsubscribe ? 'The old unsubscribe link was removed. Marketing campaigns add their own.' : '',
  ].filter(Boolean);
  return {
    name: source.name.slice(0, 80),
    subject: finalSubject,
    preheader: /[*{]/.test(preheader) ? '' : preheader,
    targetObject: target,
    html,
    text: plain,
    notes,
  };
}
