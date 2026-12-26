export interface HomeQuery {
  scope: string;
  days: number;
  previews: boolean;
  startDay: string;
  endDay: string;
}

export interface Insights {
  first: string;
  last: string;
  today: string;
  team: boolean;
  admin: boolean;
  engagement?: { day: string; tracked: number; links: number; extra?: number; opens: number; clicks: number }[];
  sources?: Record<string, number>;
  topics?: Record<string, number>;
  scheduled?: { Id: string; Template__c?: string; Scheduled__c: string }[];
  name: string;
  points: { day: string; status: string; count: number }[];
  top: { name?: string; count: number }[];
  recent: {
    Id: string;
    Template__c?: string;
    Status__c: string;
    CreatedDate: string;
    ErrorCode__c?: string;
  }[];
}

export function summarize(data: Insights) {
  const daily = new Map<
    string,
    { day: string; total: number; delivered: number; bounced: number; destinations:number; opens: number; clicks: number }
  >();
  for (let t = Date.parse(data.first); t <= Date.parse(data.last); t += 86400000) {
    const day = new Date(t).toISOString().slice(0, 10);
    daily.set(day, { day, total: 0, delivered: 0, bounced: 0, destinations:0, opens: 0, clicks: 0 });
  }
  const counts = { Delivered: 0, Sent: 0, Pending: 0, Scheduled: 0, Bounced: 0, Issues: 0, Other: 0 };
  for (const point of data.points) {
    const row = daily.get(point.day);
    if (!row) continue;
    const s = (point.status || '').toLowerCase().replace(/^test · /, '');
    const n = point.count;
    row.total += n;
    if (s === 'delivered') {
      counts.Delivered += n;
      row.delivered += n;
    } else if (s === 'sent') counts.Sent += n;
    else if (s === 'scheduled') counts.Scheduled += n;
    else if (s === 'bounced') {
      counts.Bounced += n;
      row.bounced += n;
    } else if (['queued', 'pending', 'sending', 'accepted'].includes(s)) counts.Pending += n;
    else if (['failed', 'error', 'retryable', 'complained', 'suppressed', 'rejected'].includes(s))
      counts.Issues += n;
    else counts.Other += n;
  }
  const events = { destinations:0, tracked: 0, links: 0, opens: 0, clicks: 0 };
  for (const point of data.engagement || []) {
    const row = daily.get(point.day);
    if (!row) continue;
    row.opens += point.opens;
    row.clicks += point.clicks;
    const uniqueLinks=point.clicks+(point.extra||0);
    row.destinations+=uniqueLinks;
    events.destinations+=uniqueLinks;
    events.tracked += point.tracked;
    events.links += point.links;
    events.opens += point.opens;
    events.clicks += point.clicks;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    events,
    daily: [...daily.values()],
    counts,
    total,
    issues: counts.Issues + counts.Bounced,
    rate: total ? ((100 * counts.Delivered) / total).toFixed(1) + '%' : '—',
  };
}
