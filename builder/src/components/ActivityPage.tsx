import { useCallback, useEffect, useState } from 'react';
import { salesforceBridge, type Activity } from '../bridge/salesforceBridge';
import { count, describeStatus } from '../data/statusText';
import type { SyncScheduleInfo } from '../types/template';
import { Menu } from './ui';

const failed = (item: Activity) =>
  Boolean(item.error) || /bounce|failed|complain|retryable|reject/i.test(item.status);
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ActivityPage({
  issuesOnly,
  lexOrigin,
  standalone,
  onHealth,
}: {
  issuesOnly: boolean;
  lexOrigin?: string;
  standalone: boolean;
  onHealth: () => void;
}) {
  const [entries, setEntries] = useState<Activity[]>([]);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [review, setReview] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(issuesOnly);
  const [schedule, setSchedule] = useState<SyncScheduleInfo>({ scheduled: false, nextFireTime: null });
  useEffect(() => setOnlyIssues(issuesOnly), [issuesOnly]);

  const problems = entries.filter(failed);
  const shown = onlyIssues ? problems : entries;
  const origin = lexOrigin?.replace(/\/$/, '');

  const run = useCallback(async (work: () => Promise<string | void>, fallback: string) => {
    setBusy(true);
    setNotice(null);
    setReview('');
    try {
      const text = await work();
      if (text) setNotice({ text });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : fallback, bad: true });
    } finally {
      setBusy(false);
    }
  }, []);
  const reload = useCallback(async () => setEntries(await salesforceBridge.activity()), []);

  useEffect(() => {
    void run(reload, 'Activity could not load. Check your access to FairMailer emails.');
    salesforceBridge
      .getSyncSchedule()
      .then((info) => info && typeof info === 'object' && setSchedule(info))
      .catch(() => {});
  }, [run, reload]);

  const update = (item: Activity, retry: boolean) =>
    run(async () => {
      const status = retry
        ? await salesforceBridge.retryActivity(item.id, true)
        : await salesforceBridge.refreshActivity(item);
      await reload();
      return `${item.slug || 'Direct email'}: ${status || 'review the record before another attempt.'}`;
    }, 'Check your access to activity, then refresh before you retry.');

  const syncAll = () =>
    run(async () => {
      const res = await salesforceBridge.syncStatusesNow();
      await reload();
      return `Checked ${count(res.checked, 'email')}. ${res.delivered} delivered, ${res.bounced} bounced.`;
    }, 'Statuses could not refresh. Check that your key has read access.');

  const toggleSchedule = () =>
    run(async () => {
      const next = schedule.scheduled
        ? await salesforceBridge.stopHourlySync()
        : await salesforceBridge.scheduleHourlySync();
      setSchedule(next);
      return next.scheduled ? 'Statuses now refresh every hour.' : 'Hourly refresh is off.';
    }, 'The hourly refresh could not change.');

  const exportIssues = () =>
    run(async () => {
      const all = await salesforceBridge.exportIssues();
      const rows = all.length ? all : problems;
      const csv = [
        ['RecordId', 'Object', 'RecordLabel', 'Template', 'Status', 'Error', 'EmailId', 'CreatedAt'],
        ...rows.map((p) => [
          p.recordId,
          p.objectLabel || '',
          p.recordLabel || '',
          p.slug || '',
          p.status,
          p.error || '',
          p.emailId || '',
          p.at,
        ]),
      ]
        .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `fairmailer-issues-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      return `Exported ${count(rows.length, 'issue')}.`;
    }, 'The issues could not export.');

  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Activity</h1>
        <div className="fm-actions">
          <button type="button" className="fm-btn" onClick={onHealth}>
            Delivery health
          </button>
          <button type="button" className="fm-btn is-outline" disabled={busy} onClick={() => void syncAll()}>
            Refresh statuses
          </button>
          <Menu
            label="More activity actions"
            items={[
              {
                label: schedule.scheduled ? 'Turn off hourly refresh' : 'Refresh every hour',
                disabled: busy,
                onSelect: () => void toggleSchedule(),
              },
              { label: 'Export issues to CSV', disabled: busy, onSelect: () => void exportIssues() },
            ]}
          />
        </div>
      </div>
      {standalone && <p className="fm-lead">Sample emails. In Salesforce, this shows your own sends.</p>}

      <div className="fm-toolbar">
        <div className="fm-filters" role="group" aria-label="Filter activity">
          <button type="button" className="fm-btn" aria-pressed={!onlyIssues} onClick={() => setOnlyIssues(false)}>
            All
          </button>
          <button
            type="button"
            className="fm-btn"
            aria-pressed={onlyIssues}
            onClick={() => {
              setOnlyIssues(true);
              setReview('');
            }}
          >
            Needs attention{problems.length > 0 && ` (${problems.length})`}
          </button>
        </div>
        <p className={`fm-note ${notice?.bad ? 'is-warning' : ''}`} role={notice?.bad ? 'alert' : 'status'}>
          {busy
            ? 'Checking activity…'
            : (notice?.text ?? (schedule.scheduled ? 'Statuses refresh every hour.' : 'The latest 100 emails.'))}
        </p>
      </div>

      {!busy && !shown.length ? (
        <div className="fm-none">
          <p>{onlyIssues ? 'Nothing needs attention' : 'No emails yet'}</p>
          {onlyIssues ? (
            <button type="button" className="fm-link" onClick={() => setOnlyIssues(false)}>
              Show all emails
            </button>
          ) : (
            <span className="fm-note">Emails sent from Salesforce appear here.</span>
          )}
        </div>
      ) : (
        <ul className="fm-log">
          {shown.map((item) => {
            const { kind, text } = describeStatus(item.status);
            const record =
              item.objectLabel && item.recordLabel
                ? `${item.objectLabel}: ${item.recordLabel}`
                : item.recordLabel || item.recordId;
            return (
              <li key={item.id}>
                <div className="fm-log-main">
                  <strong>{item.slug || 'Direct email'}</strong>
                  {origin && item.recordId ? (
                    <a href={`${origin}/${encodeURIComponent(item.recordId)}`} target="_blank" rel="noopener noreferrer">
                      {record}
                    </a>
                  ) : (
                    <span>{record}</span>
                  )}
                </div>
                <div className="fm-log-state">
                  <span className={`fm-status is-${failed(item) ? 'error' : kind}`}>
                    <i />
                    {text}
                  </span>
                  {item.error && <small>{item.error.replace(/_/g, ' ')}</small>}
                </div>
                <time dateTime={item.at}>{when(item.at)}</time>
                <div className="fm-log-actions">
                  {item.emailId && (
                    <a
                      className="fm-btn"
                      href={`https://fairmailer.com/dashboard/emails?id=${encodeURIComponent(item.emailId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Delivery log
                    </a>
                  )}
                  {item.refreshable && (
                    <button type="button" className="fm-btn" disabled={busy} onClick={() => void update(item, false)}>
                      Check delivery
                    </button>
                  )}
                  {item.retryable && review !== item.id && (
                    <button type="button" className="fm-btn is-outline" disabled={busy} onClick={() => setReview(item.id)}>
                      Retry
                    </button>
                  )}
                </div>
                {review === item.id && (
                  <div className="fm-log-review">
                    <p>Check the delivery log first. A retry uses the same request ID. Live keys deliver real email.</p>
                    <div className="fm-actions">
                      <button type="button" className="fm-btn" onClick={() => setReview('')}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="fm-btn fm-primary"
                        disabled={busy}
                        onClick={() => void update(item, true)}
                      >
                        Confirm retry
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
