import { expect, it } from 'vitest';
import { nextStep } from './nextStep';
const calm = { bounced: 0, issues: 0, delivered: 0, hidden: [] };

it('puts problems first, then unfinished work, then habits', () => {
  const all = { ...calm, bounced: 3, issues: 3, delivered: 40, draft: 'Welcome', weekly: false };
  expect(nextStep(all)?.title).toBe('3 addresses bounced');
  expect(nextStep({ ...all, issues: 4 })?.title).toBe('4 emails need attention');
  expect(nextStep({ ...all, bounced: 0, issues: 0 })?.title).toBe('Finish Welcome');
  expect(nextStep({ ...calm, delivered: 40, weekly: false })?.kind).toBe('weekly');
  expect(nextStep({ ...calm, delivered: 40, weekly: true })?.kind).toBe('review');
});
it('uses the singular', () => {
  expect(nextStep({ ...calm, bounced: 1, issues: 1 })?.title).toBe('1 address bounced');
  expect(nextStep({ ...calm, issues: 1 })?.title).toBe('1 email needs attention');
});
it('stays quiet when there is nothing to say, or when asked', () => {
  expect(nextStep(calm)).toBeNull();
  expect(nextStep({ ...calm, delivered: 9, weekly: true })).toBeNull();
  expect(nextStep({ ...calm, delivered: 9 })).toBeNull();
  expect(nextStep({ ...calm, delivered: 40, weekly: false, hidden: ['weekly', 'review'] })).toBeNull();
});
