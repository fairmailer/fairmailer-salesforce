import { it, expect } from 'vitest';
import { summarize, type Insights } from './insights';
const data: Insights = {
  first: '2026-03-07',
  last: '2026-03-09',
  today: '2026-03-09',
  admin: false,
  team: false,
  name: 'A',
  points: [],
  top: [],
  recent: [],
};
it('keeps missing days, including the daylight saving transition', () => {
  const r = summarize(data);
  expect(r.daily.map((d) => d.day)).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
  expect(r.rate).toBe('—');
});
it('separates delivery, acceptance, issues and pending at volume', () => {
  const r = summarize({
    ...data,
    points: ['delivered', 'sent', 'scheduled', 'bounced', 'retryable', 'queued'].map((status, i) => ({
      day: data.first,
      status,
      count: i ? 1 : 49995,
    })),
  });
  expect(r.total).toBe(50000);
  expect(r.counts.Delivered).toBe(49995);
  expect(r.issues).toBe(2);
  expect(r.daily[0].bounced).toBe(1);
  expect(r.counts.Scheduled).toBe(1);
});
it('counts unique events separately from deliveries and excludes out-of-window events', () => {
  const r = summarize({
    ...data,
    engagement: [
      { day: data.first, tracked: 10, links: 6, extra: 2, opens: 4, clicks: 3 },
      { day: '2026-01-01', tracked: 99, links: 99, opens: 99, clicks: 99 },
    ],
  });
  expect(r.events).toEqual({ destinations: 5, tracked: 10, links: 6, opens: 4, clicks: 3 });
  expect(r.daily[0].clicks).toBe(3);
  expect(r.counts.Delivered).toBe(0);
});
