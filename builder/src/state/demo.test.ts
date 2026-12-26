import { expect, it } from 'vitest';
import { compileEmailHtml, extractVariables } from '../compiler/compileEmail';
import { exampleValues } from '../data/fieldLabels';
import { findExample } from './demo';

it('matches a starter, an automation, or the page default', () => {
  expect(findExample('npsp-donation-receipt')?.targetObject).toBe('Opportunity');
  expect(findExample('quote-ready')?.targetObject).toBe('Quote');
  expect(findExample('<script>', 'order-confirmation')?.id).toBe('order-confirmation');
  expect(findExample(null, 'missing')).toBeUndefined();
});
// Every example the website links to must open without a raw merge tag.
for (const name of [
  'order-confirmation', 'quote-ready', 'npsp-donation-receipt', 'staffing-job-redeploy-alert', 'case-status-update',
  'payment-receipt', 'payment-reminder', 'welcome-onboarding', 'lead-received', 'appointment-reminder', 'contract-renewal', 'case-closed', 'account-handoff',
])
  it('fills every field of ' + name, () => {
    const p = findExample(name)!;
    const html = compileEmailHtml(p.document(), { preheader: p.preheader });
    const names = extractVariables(p.subject, p.preheader, html, '');
    const values = exampleValues(names);
    expect(names.filter((n) => !values[n])).toEqual([]);
  });
