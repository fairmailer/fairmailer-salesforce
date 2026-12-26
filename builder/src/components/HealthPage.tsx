import { useCallback, useEffect, useState } from 'react';
import { salesforceBridge } from '../bridge/salesforceBridge';
import { count } from '../data/statusText';
import { guidance } from '../state/onboarding';
import type { ConnectionInfo, HealthInfo, HealthSetting } from '../types/template';
import { Dialog } from './ui';

type Level = 'synced' | 'draft' | 'error';
interface Row {
  label: string;
  level: Level;
  text: string;
  detail?: string;
  action?: React.ReactNode;
}

const others = (names: string[]) =>
  !names.length ? '' : ` Also on for ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')}.`;

export function HealthPage({
  connection,
  checking,
  lexOrigin,
  onRefresh,
  onSetup,
  onReview,
}: {
  connection: ConnectionInfo | null;
  checking: boolean;
  lexOrigin?: string;
  onRefresh: () => void;
  onSetup: () => void;
  onReview: () => void;
}) {
  const [info, setInfo] = useState<HealthInfo | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracking, setTracking] = useState(false);

  const load = useCallback(async () => {
    setFailed('');
    try {
      setInfo(await salesforceBridge.health());
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Salesforce could not load the checks.');
    }
  }, []);
  useEffect(() => void load(), [load]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailed('');
    try {
      await work();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'The setting could not change. Try again.');
    } finally {
      setBusy(false);
    }
  };
  /** The checkbox moves at once, and moves back if Salesforce refuses. */
  const save = (setting: HealthSetting, on: boolean) => {
    if (!info) return;
    const before = info;
    setInfo(setting === 'keepContent' ? { ...info, keepContent: on } : { ...info, [setting]: { ...info[setting], me: on } });
    return run(() =>
      salesforceBridge.saveHealth(setting, on).then(setInfo, (e) => {
        setInfo(before);
        throw e;
      }),
    );
  };

  const linked = Boolean(connection?.connected && !connection.needsManageScope);
  const good = connection?.domains?.filter((d) => d.status === 'verified') || [];
  const waiting = connection?.domains?.filter((d) => d.status !== 'verified') || [];
  const { remaining, limit } = connection || {};
  const link = (href: string, text: string) => (
    <a className="fm-btn is-outline" href={href} target="_blank" rel="noopener noreferrer">
      {text}
    </a>
  );

  const rows: Row[] = [];
  if (connection) {
    rows.push({
      label: 'Connection',
      level: linked ? 'synced' : 'error',
      text: !linked ? 'Not connected' : connection.keyKind === 'test' ? 'Connected with a test key' : 'Connected with a live key',
      detail: !linked ? guidance(connection) : connection.keyKind === 'test' ? 'Emails are simulated. Nobody receives them.' : undefined,
      action: (
        <button type="button" className="fm-btn is-outline" onClick={onSetup}>
          {linked ? 'Change key' : 'Connect'}
        </button>
      ),
    });
    if (linked && connection.domainsChecked)
      rows.push({
        label: 'Sender domains',
        level: good.length ? 'synced' : 'error',
        text: good.length ? `${good.map((d) => d.domain).slice(0, 3).join(', ')} verified` : 'No verified domain',
        detail: waiting.length
          ? `Waiting for DNS: ${waiting.map((d) => d.domain).slice(0, 3).join(', ')}.`
          : good.length ? undefined : 'Emails cannot leave until one domain is verified.',
        action: link('https://fairmailer.com/dashboard/domains', good.length ? 'Manage domains' : 'Verify a domain'),
      });
    if (linked && typeof remaining === 'number' && typeof limit === 'number' && limit > 0)
      rows.push({
        label: 'Monthly emails',
        level: remaining <= 0 ? 'error' : remaining < limit / 10 ? 'draft' : 'synced',
        text: `${remaining.toLocaleString()} of ${limit.toLocaleString()} left`,
        detail: remaining < limit / 10 ? 'Upgrade before the next large send.' : undefined,
        action: link('https://fairmailer.com/dashboard/billing', 'See plan'),
      });
  }
  if (info) {
    const { week, sync } = info;
    const share = week.total7d ? week.issues7d / week.total7d : 0;
    rows.push(
      {
        label: 'Last 7 days',
        level: week.issues7d >= 5 && share >= 0.05 ? 'error' : week.issues7d ? 'draft' : 'synced',
        text: !week.total7d
          ? 'No emails yet'
          : `${count(week.total7d, 'email')}, ${week.issues7d ? `${count(week.issues7d, 'needs', 'need')} attention` : 'no problems'}`,
        detail: info.reasons.length
          ? `Most common: ${info.reasons.map((r) => `${r.code.replace(/_/g, ' ')} (${r.count.toLocaleString()})`).join(', ')}.`
          : undefined,
        action: week.issues7d > 0 && (
          <button type="button" className="fm-btn is-outline" onClick={onReview}>
            Review
          </button>
        ),
      },
      {
        label: 'Delivery updates',
        level: sync.scheduled ? 'synced' : 'draft',
        text: sync.scheduled ? 'Every hour' : 'Off',
        detail: sync.scheduled ? undefined : 'Bounces only show after someone refreshes them.',
        action: (
          <button
            type="button"
            className="fm-btn is-outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const next = await (sync.scheduled ? salesforceBridge.stopHourlySync() : salesforceBridge.scheduleHourlySync());
                setInfo({ ...info, sync: next });
              })
            }
          >
            {sync.scheduled ? 'Turn off' : 'Turn on'}
          </button>
        ),
      },
      {
        label: 'Open and click tracking',
        level: info.tracking.ready ? 'synced' : 'draft',
        text: info.tracking.ready ? 'Ready' : 'Not set up',
        detail: info.tracking.ready ? 'You choose it for each email.' : 'Optional. Everything else works without it.',
        action: !info.tracking.ready && (
          <button type="button" className="fm-btn is-outline" onClick={() => setTracking(true)}>
            Set up
          </button>
        ),
      },
    );
  }
  const problems = rows.filter((r) => r.level === 'error').length;
  const loading = !connection || checking || (!info && !failed);

  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Delivery health</h1>
        <button
          type="button"
          className="fm-btn is-outline"
          disabled={loading || busy}
          onClick={() => {
            onRefresh();
            void load();
          }}
        >
          Check again
        </button>
      </div>
      <p className="fm-lead" role="status">
        {loading
          ? 'Checking your connection, domains and recent emails…'
          : problems
            ? `${count(problems, 'thing needs', 'things need')} your attention.`
            : connection?.keyKind === 'test' ? 'Ready to test. Switch to a live key to reach inboxes.' : 'Ready to send.'}
      </p>
      {failed && (
        <div className="fm-notice is-bad" role="alert">
          <p>{failed}</p>
        </div>
      )}
      <ul className="fm-health">
        {rows.map((r) => (
          <li key={r.label}>
            <h2>{r.label}</h2>
            <div>
              <span className={`fm-status is-${r.level}`}>
                <i />
                {r.text}
              </span>
              {r.detail && <small>{r.detail}</small>}
            </div>
            {r.action}
          </li>
        ))}
      </ul>

      {info && (
        <section className="fm-part fm-health-settings">
          <h2>Notifications and records</h2>
          <label className="fm-check">
            <input type="checkbox" disabled={busy} checked={info.alerts.me} onChange={(e) => void save('alerts', e.target.checked)} />
            <span>
              Notify me when emails fail or bounces rise
              <small>In Salesforce and its mobile app, once an hour at most.{others(info.alerts.others)}
                {info.alerts.me && !info.sync.scheduled && ' Turn on delivery updates above to hear about bounces.'}
              </small>
            </span>
          </label>
          <label className="fm-check">
            <input type="checkbox" disabled={busy} checked={info.weekly.me} onChange={(e) => void save('weekly', e.target.checked)} />
            <span>
              Email me a summary every Monday
              <small>Sent, delivered, bounced and your most used templates.{others(info.weekly.others)}</small>
            </span>
          </label>
          <label className="fm-check">
            <input type="checkbox" disabled={busy} checked={info.keepContent} onChange={(e) => void save('keepContent', e.target.checked)} />
            <span>
              Keep a copy of each email on its record
              <small>Applies to everyone in your org, for emails sent from now on. Saves the recipient, subject and text.</small>
            </span>
          </label>
        </section>
      )}

      {tracking && info && (
        <TrackingDialog
          info={info}
          lexOrigin={lexOrigin}
          onClose={() => setTracking(false)}
          onChange={(next) => setInfo({ ...info, tracking: next })}
          onReload={load}
        />
      )}
    </main>
  );
}

function TrackingDialog({
  info,
  lexOrigin,
  onClose,
  onChange,
  onReload,
}: {
  info: HealthInfo;
  lexOrigin?: string;
  onClose: () => void;
  onChange: (next: HealthInfo['tracking']) => void;
  onReload: () => Promise<void>;
}) {
  const { sites, canSetUp, ready } = info.tracking;
  const [site, setSite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = site || sites.find((s) => s.chosen)?.id || sites[0]?.id || '';
  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      onChange(await salesforceBridge.enableTracking(chosen));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tracking could not turn on. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const again = async () => {
    setBusy(true);
    await onReload();
    setBusy(false);
  };
  const usable = canSetUp && sites.length > 0;
  return (
    <Dialog
      title={ready ? 'Tracking is ready' : 'Set up open and click tracking'}
      busy={busy}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="fm-btn fm-primary"
          disabled={busy || (!ready && !canSetUp)}
          onClick={() => (ready ? onClose() : void (usable ? turnOn() : again()))}
        >
          {ready ? 'Done' : usable ? (busy ? 'Turning on…' : 'Turn on tracking') : busy ? 'Checking…' : 'Check again'}
        </button>
      }
    >
      {ready ? (
        <p>Select tracking when you write an email, start a bulk send or create an automation. It stays off until you do.</p>
      ) : !canSetUp ? (
        <p>Ask a Salesforce administrator who can customize this org to open this page.</p>
      ) : sites.length ? (
        <>
          <p>Opens and clicks come back through a public Salesforce site. Its visitors can only record events for links that FairMailer sent.</p>
          <label className="fm-field">
            <span>Salesforce site</span>
            <select value={chosen} onChange={(e) => setSite(e.target.value)}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <p>Tracking needs one active Salesforce site to receive opens and clicks. This org has none yet.</p>
          <ol className="fm-how">
            <li>
              In Setup, open <b>Sites</b> and create a site with any name.
            </li>
            <li>Choose any page as the home page, save, then activate the site.</li>
            <li>Come back here and check again.</li>
          </ol>
          {lexOrigin && (
            <div className="fm-actions">
              <a
                className="fm-btn is-outline"
                href={`${lexOrigin.replace(/\/$/, '')}/lightning/setup/CustomDomain/home`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Sites in Setup
              </a>
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="is-warning">
          {error}
        </p>
      )}
    </Dialog>
  );
}
