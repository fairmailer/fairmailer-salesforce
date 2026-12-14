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

  it('preserves Salesforce merge variables inside hrefs, text, and VML buttons', () => {
    const orderStarter = STARTER_PRESETS[0];
    const html = compileEmailHtml(orderStarter.document(), { preheader: orderStarter.preheader });
    expect(html).toContain('{{Order.OrderNumber}}');
    expect(html).toContain('{{Order.BillToContact.FirstName}}');
    expect(html).toContain('https://example.com/orders/{{Order.OrderNumber}}');
    expect(html).toContain('v:roundrect');
  });
});
