import { describe, expect, it } from 'vitest';
import { recipes } from './automations';
import { describeTrigger, sentence } from './automationText';
import { exampleValues, fieldLabel, splitTokens, suggestedFields } from './fieldLabels';
import type { MergeFieldOption } from '../types/template';

const field = (apiName: string, label: string): MergeFieldOption => ({
  apiName,
  label,
  type: 'STRING',
  mergeToken: `{{Order.${apiName}}}`,
  group: apiName.includes('.') ? 'Related' : 'Direct',
});

describe('Readable field names', () => {
  it('keeps every character when splitting and joining tokens', () => {
    for (const s of ['', 'plain', '{{Order.Name}}', 'a {{x}}{{{raw_1}}} b\n{{not valid}} {{', '**#{{Order.OrderNumber}}**'])
      expect(splitTokens(s).map((p) => p.text).join('')).toBe(s);
    expect(splitTokens('{{not valid}}')).toEqual([{ text: '{{not valid}}' }]);
  });
  it('prefers org labels and names the parent when the field alone is ambiguous', () => {
    const fields = [field('BillToContact.FirstName', 'Bill To Contact > First Name'), field('Due__c', 'Ngày đến hạn')];
    expect(fieldLabel('Order.BillToContact.FirstName', fields)).toBe('First name');
    expect(fieldLabel('Order.Due__c', fields)).toBe('Ngày đến hạn');
    expect(fieldLabel('Order.BillToContact.Email')).toBe('Bill to contact email');
    expect(fieldLabel('Order.Account.Name')).toBe('Account name');
    expect(fieldLabel('invoice_number')).toBe('Invoice number');
  });
  it('does not invent values for unknown variables', () => {
    expect(exampleValues(['Order.BillToContact.FirstName', 'loyalty_tier'])).toEqual({
      'Order.BillToContact.FirstName': 'Sarah',
    });
  });
});

describe('Automation sentences', () => {
  const say = (slug: string) => sentence(recipes.find((r) => r.slug === slug)!).map((p) => p.text).join('');
  it('reads naturally for each kind of trigger', () => {
    expect(say('lead-received')).toBe('When a lead is created, send “Confirm an inquiry” to its email address.');
    expect(say('case-closed')).toBe('When a case becomes closed, send “Close a case” to the contact email.');
    expect(say('order-active')).toBe(
      'When an order changes its status to activated, send “Confirm an order” to the bill to contact email.',
    );
    expect(say('payment-reminder')).toBe(
      '3 days before an invoice reaches its due date, if status is open, send “Remind before payment” to the billing email.',
    );
  });
  it('reads naturally for the nonprofit and renewal recipes', () => {
    expect(say('npsp-payment-receipt')).toBe(
      'When an opp payment is created or updated as paid, send “NPSP payment acknowledgment” to the opportunity primary contact email.',
    );
    expect(say('afnp-gift-receipt')).toContain('When a gift transaction is created or updated with status paid, ');
    expect(say('renewal-series')).toContain('60, 30 and 7 days before a contract reaches its end date');
  });
  it('suggests the record field once and names the related ones after their parent', () => {
    const lead = (apiName: string, label: string) => ({ ...field(apiName, label), mergeToken: `{{Lead.${apiName}}}` });
    const fields = [lead('Owner.FirstName', 'Owner > First Name'), lead('CreatedBy.FirstName', 'Created By > First Name'), lead('FirstName', 'First Name'), lead('CreatedDate', 'Created Date'), lead('Company', 'Company')];
    expect(suggestedFields(fields).map((f) => f.apiName)).toEqual(['FirstName', 'Company', 'CreatedDate']);
    expect(fieldLabel('Lead.FirstName', fields)).toBe('First name');
    expect(fieldLabel('Lead.Owner.FirstName', fields)).toBe('Owner first name');
  });
  it('lets every trigger setting be edited from the sentence', () => {
    for (const r of recipes) {
      const slots = sentence(r).map((p) => p.slot);
      expect(slots).toEqual(expect.arrayContaining(['object', 'name', 'recipient']));
      if (r.timing !== 'create') expect(slots).toContain('field');
      if (r.timing === 'scheduled') expect(slots).toEqual(expect.arrayContaining(['dateField', 'value', ...(r.cadence ? [] : ['days'])]));
      expect(describeTrigger(r)).not.toMatch(/__|undefined/);
    }
  });
});
