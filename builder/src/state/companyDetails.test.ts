import { describe, expect, it } from 'vitest';
import { STARTER_PRESETS } from '../data/starters';
import type { EmailDocument } from '../types/template';
import { fillCompany, siteOf } from './companyDetails';
import { review } from './review';

const doc = (id: string) => STARTER_PRESETS.find((p) => p.id === id)!.document();
const unfinished = (d: EmailDocument) =>
  review({ slug: 'a', subject: 'a', preheader: 'a', targetObject: '', doc: d })
    .filter((c) => !c.ok && /sample link|postal/.test(c.text))
    .map((c) => c.text);
const company = { name: 'Northwind', address: '5 Pine St, Portland', sender: 'hello@northwind.test' };

describe('company details', () => {
  it('fills every picture card so only the event link is left to choose', () => {
    for (const preset of STARTER_PRESETS) {
      if (!preset.document().blocks.some((b) => b.type === 'image')) continue;
      const filled = fillCompany(preset.document(), company);
      expect(JSON.stringify(filled)).not.toMatch(/Acme|Market Street/);
      expect(unfinished(filled)).toEqual(
        preset.id === 'event-invitation' ? ['The “Save my seat” button still opens a sample link.'] : [],
      );
    }
  });
  it('never sends the sample address when the org has none', () => {
    const filled = fillCompany(doc('merry-christmas'), { ...company, address: 'US' });
    expect(JSON.stringify(filled)).not.toContain('Market Street');
    expect(unfinished(filled)).toEqual(['The footer has no postal address. Marketing emails need one.']);
  });
  it('keeps links that need a real page as unfinished', () => {
    expect(unfinished(fillCompany(doc('order-confirmation'), company))).toEqual([
      'The “Track your order” button still opens a sample link.',
    ]);
  });
  it('reads a website only from a company address', () => {
    expect(siteOf('noreply@northwind.test')).toBe('https://northwind.test');
    expect(siteOf('someone@gmail.com')).toBe('');
    expect(siteOf('')).toBe('');
  });
});
