import { expect, it } from 'vitest';
import { searchMergeFields } from './searchMergeFields';

const fields = ['Account.FirstName', 'ContactSource__c', 'FirstName'].map(apiName => ({
  apiName,
  label: apiName.replace('FirstName', 'First Name'),
  mergeToken: '{{Contact.' + apiName + '}}',
  type: 'STRING',
  group: apiName.includes('.') ? 'Related' as const : 'Direct' as const,
}));

it('filters on field names without matching the common object prefix', () => {
  expect(searchMergeFields(fields, ' contact ')).toEqual([fields[1]]);
  expect(searchMergeFields(fields, 'account name')).toEqual([fields[0]]);
  expect(searchMergeFields(fields, 'missing')).toEqual([]);
  expect(searchMergeFields(fields, '')).toEqual(fields);
});

it('prioritizes exact names and accepts qualified paths and pasted tokens', () => {
  expect(searchMergeFields(fields, 'FIRST NAME')).toEqual([fields[2], fields[0]]);
  expect(searchMergeFields(fields, 'Contact.First')).toEqual([fields[2]]);
  expect(searchMergeFields(fields, fields[0].mergeToken)).toEqual([fields[0]]);
});
