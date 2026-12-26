import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { salesforceBridge as bridge } from '../bridge/salesforceBridge';
import { count, describeStatus } from '../data/statusText';
import { summarize, type HomeQuery, type Insights } from '../state/insights';
import { nextStep, type Dismissible } from '../state/nextStep';
import { preferences } from '../state/onboarding';
import type { ConnectionInfo } from '../types/template';

const DAY = 86400000;
const num = (n: number) => n.toLocaleString();
const percent = (n: number, of: number) => (of ? ((100 * n) / of).toFixed(1) + '%' : 'None tracked');
/** Days arrive as YYYY-MM-DD in the org's time zone, so they must not shift again here. */
const shortDay = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const when = (at: string) => {
  const date = new Date(at);
  return isNaN(date.getTime())
    ? at
    : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export function HomePage({
  connection,
  linked,
  user,
  draft,
  onDraft,
  onSetup,
  onTemplates,
  onSend,
  onReview,
  onActivity,
}: {
  connection: ConnectionInfo | null;
  linked: boolean;
  user: string;
  /** Name of a template that is saved but not synced. */
  draft?: string;
  onDraft: () => void;
  onSetup: () => void;
  onTemplates: () => void;
  onSend: () => void;
  onReview: () => void;
  onActivity: () => void;
}) {
  const [query, setQuery] = useState<HomeQuery>({ scope: 'mine', days: 7, previews: false, startDay: '', endDay: '' });
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Insights>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [composeFailed, setComposeFailed] = useState(false);
  const patch = (change: Partial<HomeQuery>) => setQuery((prev) => ({ ...prev, ...change }));

  const { scope, days, previews, startDay, endDay } = query;
  const invalid =
    days === -1 &&
    (!startDay || !endDay || endDay < startDay || Date.parse(endDay) - Date.parse(startDay) >= 90 * DAY);

  useEffect(() => {
    if (invalid) return;
    let active = true;
    setBusy(true);
    setFailed(false);
    bridge
      .insights(query)
      .then((result) => active && setData(result))
      .catch(() => active && setFailed(true))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, [query, version, invalid]);

  // Opens and clicks keep arriving, so refresh them while the page is visible.
  const live = Boolean(!busy && !invalid && !failed && data?.engagement?.length);
  useEffect(() => {
    if (!live) return;
    let active = true;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      bridge
        .insights(query)
        .then((result) => active && setData(result))
        .catch(() => active && setFailed(true));
    }, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [live, query, version]);

  const compose = async () => {
    setComposeFailed(false);
    try {
      await bridge.composeFromHome();
      setVersion((v) => v + 1);
    } catch {
      setComposeFailed(true);
    }
  };

  const [weekly, setWeekly] = useState<boolean>();
  const [weeklyState, setWeeklyState] = useState<'saving' | 'on' | 'failed'>();
  const [hidden, setHidden] = useState(
    () => (preferences(user).read('hideNext') || '').split(',').filter(Boolean) as Dismissible[],
  );
  useEffect(() => {
    let active = true;
    bridge
      .health()
      .then((info) => active && setWeekly(info.weekly.me))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const hide = (kind: Dismissible) => {
    const next = [...hidden, kind];
    setHidden(next);
    preferences(user).write('hideNext', next.join(','));
  };
  const turnOnWeekly = async () => {
    setWeeklyState('saving');
    try {
      setWeekly((await bridge.saveHealth('weekly', true)).weekly.me);
      setWeeklyState('on');
    } catch {
      setWeeklyState('failed');
    }
  };

  const domain = connection?.domains?.find((d) => d.status === 'verified');
  const ready = !invalid && !busy && !failed && data;
  const isNew = ready && scope === 'mine' && !previews && days === 7 && !data.points.length;

  const sum = ready && !previews && scope === 'mine' ? summarize(data) : null;
  const next = sum && !isNew
    ? nextStep({
        bounced: sum.counts.Bounced,
        issues: sum.issues,
        delivered: sum.counts.Delivered,
        draft,
        weekly,
        hidden,
      })
    : null;
  const act = () => {
    if (next?.kind === 'issues') onReview();
    else if (next?.kind === 'draft') onDraft();
    else if (next?.kind === 'weekly') void turnOnWeekly();
  };

  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>{data?.name ? `Welcome, ${data.name}` : 'Welcome'}</h1>
        <div className="fm-actions">
          <button type="button" className="fm-btn" onClick={onSend}>
            Bulk send
          </button>
          <button type="button" className="fm-btn fm-primary" onClick={() => void compose()}>
            New email
          </button>
        </div>
      </div>
      {composeFailed && (
        <div className="fm-notice is-bad" role="alert">
          <p>We could not confirm if the email was sent. Check Activity before you try again.</p>
          <button type="button" className="fm-btn is-outline" onClick={onActivity}>
            Open Activity
          </button>
        </div>
      )}

      {weeklyState === 'on' && (
        <p className="fm-note" role="status">
          Your first summary arrives next Monday.
        </p>
      )}
      {next && (
        <section className="fm-next" aria-label="Next for you">
          <div>
            <h2>{next.title}</h2>
            <p>{weeklyState === 'failed' && next.kind === 'weekly' ? 'This could not be saved. Try again.' : next.detail}</p>
          </div>
          <div className="fm-actions">
            {next.kind === 'review' ? (
              <a
                className="fm-btn fm-primary"
                href="https://fairmailer.com/support#salesforce-review"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => hide('review')}
              >
                {next.action}
              </a>
            ) : (
              <button type="button" className="fm-btn fm-primary" disabled={weeklyState === 'saving'} onClick={act}>
                {weeklyState === 'saving' ? 'Saving…' : next.action}
              </button>
            )}
            {(next.kind === 'weekly' || next.kind === 'review') && (
              <button
                type="button"
                className="fm-btn fm-icon"
                aria-label="Hide this suggestion"
                onClick={() => hide(next.kind as Dismissible)}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </section>
      )}

      <div className="fm-toolbar">
        <div className="fm-selects">
          <select aria-label="Activity scope" value={scope} onChange={(e) => patch({ scope: e.target.value })}>
            <option value="mine">My emails</option>
            {data?.team && <option value="team">Me and my team</option>}
            {data?.admin && <option value="all">Everyone</option>}
          </select>
          <select aria-label="Time period" value={days} onChange={(e) => patch({ days: Number(e.target.value) })}>
            <option value={1}>Today</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={0}>This month</option>
            <option value={-1}>Custom dates</option>
          </select>
          <select
            aria-label="Email type"
            value={String(previews)}
            onChange={(e) => patch({ previews: e.target.value === 'true' })}
          >
            <option value="false">Live emails</option>
            <option value="true">Tests and previews</option>
          </select>
          {days === -1 && (
            <>
              <input
                type="date"
                className="fm-input"
                aria-label="From date"
                max={data?.today}
                value={startDay}
                onChange={(e) => patch({ startDay: e.target.value })}
              />
              <input
                type="date"
                className="fm-input"
                aria-label="To date"
                max={data?.today}
                value={endDay}
                onChange={(e) => patch({ endDay: e.target.value })}
              />
            </>
          )}
        </div>
        <button
          type="button"
          className="fm-btn fm-icon"
          aria-label="Refresh activity"
          title="Refresh activity"
          disabled={busy || invalid}
          onClick={() => setVersion((v) => v + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </div>

      {invalid ? (
        <p className="fm-lead">Choose up to 90 days, ending today or earlier.</p>
      ) : failed ? (
        <p className="fm-lead is-warning" role="alert">
          Activity could not load. Check your access to FairMailer emails, then refresh.
        </p>
      ) : !data ? (
        <p className="fm-lead" role="status">
          Loading activity…
        </p>
      ) : isNew ? (
        <section className="fm-start">
          <h2>Send your first email from Salesforce</h2>
          <ol>
            <li className={linked ? 'is-done' : ''}>{linked ? 'FairMailer is connected' : 'Connect FairMailer'}</li>
            <li className={domain ? 'is-done' : ''}>
              {domain ? `${domain.domain} is verified` : 'Verify the domain you send from'}
            </li>
            <li>Choose a template and preview it with a real record</li>
          </ol>
          <button type="button" className="fm-btn is-outline is-large" onClick={linked && domain ? onTemplates : onSetup}>
            {linked && domain ? 'Choose a template' : 'Continue setup'}
          </button>
        </section>
      ) : (
        <div className={busy ? 'is-stale' : ''} aria-busy={busy}>
          <Report data={data} previews={previews} onReview={onReview} onActivity={onActivity} />
        </div>
      )}
    </main>
  );
}

const METRICS = {
  total: 'All emails',
  delivered: 'Delivered',
  bounced: 'Bounced',
  opens: 'Unique opens',
  clicks: 'Unique clicks',
  destinations: 'Links clicked',
};
type Metric = keyof typeof METRICS;

function Report({
  data,
  previews,
  onReview,
  onActivity,
}: {
  data: Insights;
  previews: boolean;
  onReview: () => void;
  onActivity: () => void;
}) {
  const { events, counts, daily, total, issues, rate } = summarize(data);
  const topics = previews ? [] : Object.entries(data.topics || {}).filter(([, n]) => n > 0);
  const sources: [string, number][] = Object.entries(data.sources || {});
  const other = total - sources.reduce((sum, [, n]) => sum + n, 0);
  if (sources.length && other > 0) sources.push(['Other records', other]);

  if (!total && !data.scheduled?.length)
    return (
      <div className="fm-none">
        <p>No activity in this view</p>
        <span className="fm-note">Try another period. Tests from Studio appear under Tests and previews.</span>
      </div>
    );
  return (
    <>
      <dl className="fm-kpis">
        <div>
          <dt>Emails</dt>
          <dd>{num(total)}</dd>
        </div>
        <div>
          <dt>Delivered</dt>
          <dd>{num(counts.Delivered)}</dd>
        </div>
        <div>
          <dt>Delivery rate</dt>
          <dd>{rate}</dd>
        </div>
        <div>
          <dt>Need attention</dt>
          <dd>{num(issues)}</dd>
          {issues > 0 && (
            <button type="button" className="fm-link" onClick={onReview}>
              Review
            </button>
          )}
        </div>
      </dl>

      {total > 0 && <Daily daily={daily} opens={events.tracked > 0} clicks={events.links > 0} />}

      <div className="fm-columns">
        {total > 0 && (
          <section>
            <h2>Delivery</h2>
            <Bars
              total={total}
              rows={Object.entries(counts).map(([label, n]) => [label, n, ['Bounced', 'Issues'].includes(label)])}
            />
            {counts.Bounced > 0 && <p className="fm-note">Check bounced addresses before you send to them again.</p>}
          </section>
        )}
        {events.tracked > 0 && (
          <section>
            <h2>Engagement</h2>
            <dl className="fm-facts">
              <div>
                <dt>Opened</dt>
                <dd>
                  {num(events.opens)} of {num(events.tracked)}, {percent(events.opens, events.tracked)}
                </dd>
              </div>
              <div>
                <dt>Clicked</dt>
                <dd>
                  {events.links
                    ? `${num(events.clicks)} of ${num(events.links)}, ${percent(events.clicks, events.links)}`
                    : 'No tracked links'}
                </dd>
              </div>
              <div>
                <dt>Links clicked</dt>
                <dd>{num(events.destinations)}</dd>
              </div>
            </dl>
            <p className="fm-note">
              Each email counts once for opens and clicks. Image blocking and security scanners change these numbers.
            </p>
          </section>
        )}
        {data.top.length > 0 && (
          <section>
            <h2>Top templates</h2>
            <Bars total={total} rows={data.top.map((t) => [t.name || 'Direct email', t.count])} />
          </section>
        )}
        {sources.length > 0 && (
          <section>
            <h2>Sent from</h2>
            <Bars total={total} rows={sources} />
          </section>
        )}
        {data.recent.length > 0 && (
          <section>
            <div className="fm-section-head">
              <h2>Recent</h2>
              <button type="button" className="fm-link" onClick={onActivity}>
                See all
              </button>
            </div>
            <ul className="fm-lines">
              {data.recent.map((r) => {
                const { kind, text } = describeStatus(r.Status__c);
                return (
                  <li key={r.Id}>
                    <div>
                      <strong>{r.Template__c || 'Direct email'}</strong>
                      <span className={`fm-status is-${r.ErrorCode__c ? 'error' : kind}`}>
                        <i />
                        {text}
                      </span>
                    </div>
                    <time dateTime={r.CreatedDate}>{when(r.CreatedDate)}</time>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {Boolean(data.scheduled?.length) && (
          <section>
            <h2>Scheduled</h2>
            <ul className="fm-lines">
              {data.scheduled!.map((row) => (
                <li key={row.Id}>
                  <strong>{row.Template__c || 'Direct email'}</strong>
                  <time>{when(row.Scheduled__c)}</time>
                </li>
              ))}
            </ul>
          </section>
        )}
        {topics.length > 0 && (
          <section>
            <h2>By purpose</h2>
            <Bars total={Math.max(...topics.map(([, n]) => n))} rows={topics} />
            <p className="fm-note">Counts use the standard template names and confirmed job interest.</p>
          </section>
        )}
      </div>
    </>
  );
}

function Daily({
  daily,
  opens,
  clicks,
}: {
  daily: ReturnType<typeof summarize>['daily'];
  opens: boolean;
  clicks: boolean;
}) {
  const [chosen, setChosen] = useState<Metric>('total');
  const shown = (Object.keys(METRICS) as Metric[]).filter(
    (m) => (m !== 'opens' || opens) && (!['clicks', 'destinations'].includes(m) || clicks),
  );
  const metric = shown.includes(chosen) ? chosen : 'total';
  const peak = Math.max(0, ...daily.map((d) => d[metric]));
  return (
    <section className="fm-daily">
      <div className="fm-section-head">
        <h2>By day</h2>
        <div className="fm-selects">
          <select aria-label="Daily metric" value={metric} onChange={(e) => setChosen(e.target.value as Metric)}>
            {shown.map((m) => (
              <option key={m} value={m}>
                {METRICS[m]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className={`fm-bars ${daily.length <= 7 ? 'is-labeled' : ''} ${metric === 'bounced' ? 'is-bad' : ''}`}>
        <span className="fm-bars-peak" aria-hidden="true">
          {daily.length > 7 && num(peak)}
        </span>
        {daily.map((d) => {
          const label = `${shortDay(d.day)}: ${num(d[metric])}`;
          return (
            <div key={d.day} role="img" tabIndex={0} aria-label={label} data-tip={label}>
              <i style={{ height: `${peak ? (d[metric] * 100) / peak : 0}%` }}>
                {daily.length <= 7 && <b>{num(d[metric])}</b>}
              </i>
              {daily.length <= 7 && <small>{shortDay(d.day)}</small>}
            </div>
          );
        })}
      </div>
      {daily.length > 7 && (
        <div className="fm-bars-axis" aria-hidden="true">
          <span>{shortDay(daily[0].day)}</span>
          <span>{shortDay(daily[daily.length - 1].day)}</span>
        </div>
      )}
      <p className="fm-note">Emails count on the day they were created, including scheduled ones.</p>
    </section>
  );
}

/** Labels carry the meaning. Orange only repeats what "Bounced" and "Issues" already say. */
function Bars({ rows, total }: { rows: [string, number, boolean?][]; total: number }) {
  return (
    <ul className="fm-meters">
      {rows
        .filter(([, n]) => n > 0)
        .map(([label, n, bad]) => (
          <li key={label} title={`${label}: ${count(n, 'email')}`}>
            <span>{label}</span>
            <b>{num(n)}</b>
            <i className={bad ? 'is-bad' : ''}>
              <i style={{ width: `${Math.max(1, (100 * n) / (total || 1))}%` }} />
            </i>
          </li>
        ))}
    </ul>
  );
}
