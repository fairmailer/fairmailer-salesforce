import { describe, it, expect } from 'vitest';
import { recipes, starter, remapRecipe, flowXml, defaultBrand } from './automations';
import { compileEmailHtml } from '../compiler/compileEmail';

describe('Automation drafts', () => {
  it('keeps all flows inactive and reuses the chosen design slug', () => {
    expect(new Set(recipes.map((r) => r.slug)).size).toBe(24);
    for (const recipe of recipes) {
      const xml = flowXml(recipe, 'team@example.org');
      expect(xml).not.toContain('<name>tracking</name>');
      expect(flowXml({ ...recipe, tracking: true }, 'team@example.org')).toContain('<booleanValue>true</booleanValue>');
      expect(xml).toContain('<status>Draft</status>');
      expect(xml).toContain('<defaultConnectorLabel>Skip</defaultConnectorLabel>');
      if (recipe.object === 'Opportunity') {
        expect(xml).toContain('<object>OpportunityContactRole</object>');
        expect(xml).toContain('FindPrimary.Contact.Email');
      } else if (recipe.object === 'Event') {
        expect(xml).toContain('FindContact.HasOptedOutOfEmail');
        expect(xml).toContain('$Record.WhoId');
      } else expect(xml).toContain('$Record.' + recipe.recipient);
      if (['Lead', 'Contact', 'Opportunity'].includes(recipe.object))
        expect(xml).toContain('HasOptedOutOfEmail');
      if (recipe.object === 'Case') expect(xml).toContain('$Record.SuppliedEmail');
      expect(xml).toContain(recipe.slug);
      expect(xml).toContain(recipe.dateField ? '<timeSource>RecordField' : 'AsyncAfterCommit');
      const html = compileEmailHtml(
        starter(recipe, { ...defaultBrand, company: 'Example Brand' }).document(),
      );
      expect(html).toContain('Example Brand');
      expect(html).not.toContain('Acme Corp');
    }
  });
  it('uses renewal offsets with distinct keys and guards pending quotes', () => {
    expect(recipes.filter((r) => r.object === 'Contract').map((r) => r.days)).toEqual([30, 60, 14, 7, 1]);
    const xml = flowXml(
      recipes.find((r) => r.cadence)!,
      'a@example.org',
    );
    for (const days of [60, 30, 7]) {
      expect(xml).toContain('<offsetNumber>-' + days + '</offsetNumber>');
      expect(xml).toContain('<elementReference>EventKey' + days + '</elementReference>');
      expect(xml).toContain('<name>SendFairMailer' + days + '</name>');
    }
    for (const r of recipes.filter((r) => r.timing === 'match'))
      expect(flowXml(r, 'a@example.org')).toContain('CreateAndUpdate');
    const reminder = recipes.find((r) => r.slug === 'quote-expiring')!;
    expect(reminder).toMatchObject({
      dateField: 'ExpirationDate',
      days: 3,
      field: 'Status',
      value: 'Presented',
    });
  });
  it('threads only Cases and uses a distinct event key after a new resolution', () => {
    const route = 'help@example.org';
    expect(flowXml({ ...recipes[2], caseReplyTo: route }, 'test@example.org')).toContain(
      '<name>caseReplyTo</name>',
    );
    expect(flowXml(recipes[2], 'test@example.org')).toContain('TEXT({!$Record.ClosedDate})');
    expect(() => flowXml({ ...recipes[0], caseReplyTo: route }, 'test@example.org')).toThrow();
    expect(() => flowXml({ ...recipes[2], caseReplyTo: 'bad' }, 'test@example.org')).toThrow();
  });
  it('builds appointment buttons only for configured booking links', () => {
    const r = recipes.find((r) => r.object === 'ServiceAppointment')!;
    const appointmentLinks = {
      Confirm: 'https://booking.example.org/confirm',
      Reschedule: 'https://booking.example.org/move',
      Cancel: 'https://booking.example.org/cancel',
    };
    const html = compileEmailHtml(starter({ ...r, appointmentLinks }, defaultBrand).document());
    for (const link of Object.values(appointmentLinks)) expect(html).toContain(link);
    expect(() =>
      starter({ ...r, appointmentLinks: { Cancel: 'javascript:alert(1)' } }, defaultBrand).document(),
    ).toThrow();
  });
  it('maps invoice dates and optional amounts to the selected billing schema', () => {
    const preset = recipes.find((r) => r.slug === 'payment-reminder')!;
    const cleared = remapRecipe(preset, { object: '', dateField: '' });
    const mapped = remapRecipe(cleared, { object: 'Bill__c', dateField: 'Due__c' });
    expect(mapped.subject).toContain('{{Bill__c.Due__c}}');
    const html = compileEmailHtml(starter({ ...mapped, amountField: 'Balance__c' }, defaultBrand).document());
    expect(html).toContain('{{Bill__c.Balance__c}}');
    expect(html).not.toContain('Invoice__c');
  });
  it('supports 2-level NPSP payment recipient paths and vertical recipes', () => {
    const npsp = recipes.find((r) => r.slug === 'npsp-payment-receipt')!;
    const xml = flowXml(npsp, 'giving@nonprofit.org');
    expect(xml).toContain('$Record.npe01__Opportunity__r.npsp__Primary_Contact__r.Email');
    const afnp = recipes.find((r) => r.slug === 'afnp-gift-receipt')!;
    expect(flowXml(afnp, 'giving@nonprofit.org')).toContain('$Record.Donor.PersonEmail');
    const staffing = recipes.find((r) => r.slug === 'staffing-placement-redeploy')!;
    expect(flowXml(staffing, 'talent@staffing.example')).toContain('$Record.Candidate__r.Email');
  });
  it('escapes metadata and refuses invalid paths', () => {
    expect(flowXml({ ...recipes[1], name: 'A & B' }, 'a@b.co')).toContain('A &amp; B');
    expect(() => flowXml({ ...recipes[0], recipient: 'invalid<name' }, 'a@b.co')).toThrow();
    expect(() => flowXml(recipes[0], '')).toThrow();
  });
});
