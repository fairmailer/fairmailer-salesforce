import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applySampleValues,
  compileEmailHtml,
  compileEmailText,
  extractVariables,
  FAIRMAILER_MAX_BODY_BYTES,
  isValidSlug,
  slugifyName,
  utf8ByteLength,
} from './compileEmail';
import { STARTER_PRESETS } from '../data/starters';

describe('compileEmail utilities', () => {
  it('slugifies and validates slugs matching FairMailer backend rules', () => {
    expect(slugifyName('Order Receipt #1!')).toBe('order-receipt-1');
    expect(slugifyName('  Welcome Email  ')).toBe('welcome-email');
    expect(isValidSlug('welcome-v2_a')).toBe(true);
    expect(isValidSlug('Welcome')).toBe(false);
    expect(isValidSlug('-bad')).toBe(false);
    expect(isValidSlug('../bad')).toBe(false);
  });

  it('extracts dotted Salesforce merge fields and triple-braced vars', () => {
    const vars = extractVariables(
      'Order #{{Order.OrderNumber}} for {{ Contact.FirstName }}',
      '<p>{{Contact.Account.Name}}</p> {{{raw_badge}}} {{not valid}}'
    );
    expect(vars).toEqual([
      'Contact.Account.Name',
      'Contact.FirstName',
      'Order.OrderNumber',
      'raw_badge',
    ]);
  });

  it('applies sample values safely with HTML escaping for double braces', () => {
    const out = applySampleValues(
      'Hi {{Contact.FirstName}} {{{badge}}} {{missing}}',
      { 'Contact.FirstName': '<Alex>', badge: '<b>VIP</b>' },
      true
    );
    expect(out).toBe('Hi &lt;Alex&gt; <b>VIP</b> {{missing}}');
  });

  it('compiles all starter presets into email-safe table HTML & plain text under 128 KB', () => {
    for (const preset of STARTER_PRESETS) {
      const doc = preset.document();
      const html = compileEmailHtml(doc, { preheader: preset.preheader });
      const text = compileEmailText(doc);

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('role="presentation"');
      expect(utf8ByteLength(html)).toBeLessThan(FAIRMAILER_MAX_BODY_BYTES);
      expect(text.length).toBeGreaterThan(20);
    }
  });

  it('keeps the sample company name out of card text, where brand settings cannot replace it', () => {
    for (const preset of STARTER_PRESETS.filter((p) => p.document().blocks.some((b) => b.type === 'image'))) {
      const rest = preset.document().blocks.map((b) => ({ ...b, brandName: '', companyName: '' }));
      expect(preset.subject + JSON.stringify(rest)).not.toContain('Acme');
    }
  });

  it('gives every pictured starter a public JPG that exists in the website folder', () => {
    const pictures = STARTER_PRESETS.flatMap((p) => p.document().blocks.filter((b) => b.type === 'image'));
    expect(pictures).toHaveLength(6);
    for (const block of pictures) {
      if (block.type !== 'image') continue;
      expect(block.alt).not.toBe('');
      const [, file] = block.src.match(/^https:\/\/fairmailer\.com\/email\/([a-z-]+\.jpg)$/) || [];
      expect(file).toBeTruthy();
      // The website folder is absent when this app is checked out on its own.
      if (existsSync('../../../website')) expect(existsSync(`../../../website/email/${file}`)).toBe(true);
    }
  });

  it('preserves Salesforce merge variables inside hrefs, text, and VML buttons', () => {
    const orderStarter = STARTER_PRESETS[0];
    const html = compileEmailHtml(orderStarter.document(), { preheader: orderStarter.preheader });
    expect(html).toContain('{{Order.OrderNumber}}');
    expect(html).toContain('{{Order.BillToContact.FirstName}}');
    expect(html).toContain('https://example.com/orders/{{Order.OrderNumber}}');
    expect(html).toContain('v:roundrect');
  });
});
