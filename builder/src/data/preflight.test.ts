import { expect, it } from 'vitest';
import { recipes } from './automations';
import { preflight } from './preflight';
const connection = { connected: true, domains: [{ domain: 'example.org', status: 'verified' }] };
const field = (apiName: string, type: string) => ({
  apiName,
  type,
  label: apiName,
  group: 'Direct' as const,
  mergeToken: '',
});
const sender = 'team@EXAMPLE.org';
it('checks sender, recipient, merge access and scope independently', () => {
  const lead = recipes[0];
  const fields = [
    field('HasOptedOutOfEmail', 'Boolean'),
    field('FirstName', 'String'),
    field('Email', 'Email'),
  ];
  expect(preflight(lead, fields, sender, connection)).toEqual([]);
  expect(preflight(lead, [], sender, null)).toHaveLength(3);
  expect(
    preflight(lead, [field('Email', 'String')], 'x@other.org', { ...connection, needsManageScope: true }),
  ).toHaveLength(5);
});
it('validates schedule, filters and custom fields', () => {
  const r = recipes.find((x) => x.slug === 'payment-reminder')!;
  const fields = [field(r.recipient, 'EMAIL'), field(r.dateField, 'Date'), field(r.field, 'Picklist')];
  expect(preflight(r, fields, sender, connection)).toEqual([]);
  expect(preflight(r, [fields[0], field(r.dateField, 'Text')], sender, connection)).toHaveLength(2);
});
