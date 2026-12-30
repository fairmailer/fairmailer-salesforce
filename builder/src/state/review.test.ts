import { describe, expect, it } from 'vitest';
import { ITEMS_MARK, compileEmailHtml, compileEmailText } from '../compiler/compileEmail';
import { DEFAULT_THEME, createBlock } from '../data/starters';
import type { EmailBlock, EmailDocument } from '../types/template';
import { draftVariables, dropTokens, review, sceneValues, sendRules } from './review';

const text = (value: string) => ({ ...createBlock('text'), text: value }) as EmailBlock;
const doc = (...blocks: EmailBlock[]): EmailDocument => ({ version: 1, theme: DEFAULT_THEME, blocks });
const base = { slug: 'receipt', subject: 'Hi', preheader: 'Thanks', targetObject: 'Order' };
const open = (d: EmailDocument, change = {}) =>
  review({ ...base, doc: d, ...change }).filter((c) => !c.ok);

describe('review before publishing', () => {
  it('has nothing to say about a finished email', () => {
    expect(open(doc(text('Thank you.')))).toEqual([]);
  });
  it('blocks only what cannot be sent', () => {
    expect(open(doc(text('Hi')), { subject: ' ' })[0]).toMatchObject({ blocks: true, fix: { select: { blockId: 'inbox' } } });
    expect(open(doc(createBlock('items')), { targetObject: 'Contact' })[0].blocks).toBe(true);
    expect(open(doc(createBlock('items')))).toEqual([]);
    expect(open(doc(text('Hi')), { preheader: '' })[0].blocks).toBeUndefined();
  });
  it('points at the button inside a column', () => {
    const columns = createBlock('columns');
    if (columns.type !== 'columns') throw new Error();
    const button = { ...createBlock('button'), url: 'nowhere' };
    columns.rightBlocks = [button as never];
    expect(open(doc(columns))[0].fix?.select).toEqual({ blockId: columns.id, columnSide: 'right', childId: button.id });
  });
  it('finds gaps and fields from another object', () => {
    const d = doc(text('Hi {{Order.Account.Name}} and {{Contact.FirstName}}'));
    const found = open(d).map((c) => c.text);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('does not come from Order');
    expect(found[1]).toContain('leaves a gap');
    d.fields = { 'Order.Account.Name': { fallback: 'your team' } };
    expect(open(d)).toHaveLength(1);
  });
});

describe('empty fields', () => {
  const d = doc(text('Hi {{Contact.FirstName}} {{Contact.Title}} {{Contact.Email}}'), createBlock('items'));
  d.fields = {
    'Contact.FirstName': { fallback: ' there ' },
    'Contact.Title': { fallback: 'x', required: true },
    'Contact.Phone': { fallback: 'unused' },
  };
  it('stores rules only for fields in the email', () => {
    expect(sendRules(d, draftVariables({ subject: '', preheader: '', doc: d }))).toEqual({
      'Contact.FirstName': { fallback: 'there' },
      'Contact.Title': { required: true },
      line_items: {},
    });
  });
  it('previews each case as it arrives', () => {
    const names = ['Contact.FirstName', 'Contact.Title', 'Contact.Email'];
    const samples = { 'Contact.FirstName': 'Sarah', 'Contact.Title': 'CTO' };
    expect(sceneValues('Missing values', names, samples, d.fields)).toEqual({
      'Contact.FirstName': ' there ',
      'Contact.Title': 'CTO',
      'Contact.Email': '',
    });
    expect(sceneValues('Long values', names, samples)['Contact.FirstName']).toBe('Sarah Sarah Sarah');
    expect(dropTokens('Hi {{Contact.Email}}!')).toBe('Hi !');
  });
  it('leaves one mark for the products and shows examples in a preview', () => {
    expect(compileEmailHtml(d).split(ITEMS_MARK)).toHaveLength(2);
    expect(compileEmailText(d)).toContain(ITEMS_MARK);
    const shown = compileEmailHtml(d, { sampleValues: {} });
    expect(shown).not.toContain(ITEMS_MARK);
    expect(shown).toContain('Trail jacket');
  });
});
