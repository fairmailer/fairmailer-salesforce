import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  salesforceBridge as bridge,
  type Broadcast,
  type SequencePlan,
  type SequenceReport,
  type SequenceReview,
} from '../bridge/salesforceBridge';
import { count } from '../data/statusText';
import type { TemplateRecord } from '../types/template';
import { PickField } from './PickField';

const findRecords = (object: string) => async (term: string) =>
  (await bridge.searchRecords(object, term)).map((r) => ({ id: r.id, label: r.label, detail: r.subtitle }));
const designsFor = (templates: TemplateRecord[], object: string) =>
  templates.filter((t) => t.id && t.targetObject === object && t.text?.trim());

export function CampaignsPage({ templates, onBack }: { templates: TemplateRecord[]; onBack: () => void }) {
  const [channel, setChannel] = useState<'sales' | 'marketing'>('sales');
  return (
    <main className="fm-page">
      <button type="button" className="fm-link fm-back" onClick={onBack}>
        <ArrowLeft size={16} />
        Bulk send
      </button>
      <div className="fm-page-head">
        <h1>Campaigns</h1>
        <div className="fm-segmented" role="group" aria-label="Kind of campaign">
          <button type="button" aria-pressed={channel === 'sales'} onClick={() => setChannel('sales')}>
            Sales follow-up
          </button>
          <button type="button" aria-pressed={channel === 'marketing'} onClick={() => setChannel('marketing')}>
            Marketing
          </button>
        </div>
      </div>
      {channel === 'sales' ? <Sales templates={templates} /> : <Marketing templates={templates} />}
    </main>
  );
}

const emptyPlan: SequencePlan = {
  run: '',
  source: '',
  audience: 'Contact',
  segment: '',
  first: '',
  alternate: null,
  followup: null,
  last: null,
  footer: '',
  unsubscribe: '',
  callTask: false,
};

function Sales({ templates }: { templates: TemplateRecord[] }) {
  const [kind, setKind] = useState<'Campaign' | 'Lead' | 'Contact'>('Campaign');
  const [sourceLabel, setSourceLabel] = useState('');
  const [plan, setPlan] = useState(emptyPlan);
  const [services, setServices] = useState<string[] | null>(null);
  const [summary, setSummary] = useState<SequenceReview>();
  const [confirmed, setConfirmed] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [rows, setRows] = useState<SequenceReport[] | null>(null);
  const [stopping, setStopping] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    bridge
      .unsubscribeServices()
      .then((list) => {
        if (!active) return;
        setServices(list);
        setPlan((prev) => ({ ...prev, unsubscribe: prev.unsubscribe || list[0] || '' }));
      })
      .catch(() => active && setServices([]));
    return () => {
      active = false;
    };
  }, []);

  const clear = () => {
    setSummary(undefined);
    setConfirmed(false);
    setStopping('');
    setNotice(null);
  };
  /** A review only covers the plan it was made for. */
  const patch = (change: Partial<SequencePlan>) => {
    clear();
    setCursor(undefined);
    if ('source' in change) setRows(null);
    setPlan((prev) => ({ ...prev, ...change }));
  };
  const perform = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      clear();
      setNotice({ text: error instanceof Error ? error.message : 'Check your Salesforce access.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const report = async () => setRows(await bridge.reportSequence(plan.source));
  const review = async (next?: string) => {
    clear();
    setCursor(next);
    setSummary(await bridge.prepareSequence(plan, next));
  };
  const start = async () => {
    if (!summary || !confirmed || !summary.eligible) return;
    clear();
    const result = await bridge.prepareSequence(plan, cursor, summary.review);
    setCursor(result.next || undefined);
    await report();
    setNotice({ text: `${count(result.eligible, 'person', 'people')} enrolled. The first email goes out shortly.` });
  };

  const designs = designsFor(templates, plan.audience);
  const step = (key: 'first' | 'alternate' | 'followup' | 'last', label: string, none: string) => (
    <label className="fm-field">
      <span>{label}</span>
      <select
        value={plan[key] || ''}
        disabled={key === 'last' && !plan.followup}
        onChange={(e) =>
          patch({
            [key]: e.target.value || null,
            ...(key === 'followup' && !e.target.value ? { last: null } : {}),
          })
        }
      >
        <option value="">{none}</option>
        {designs.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <p className="fm-lead">
        Salesforce sends these emails from your own account, so a FairMailer test key does not stop them. Only people
        who opted in and have not opted out get them.
      </p>
      <div className="fm-split">
        <fieldset className="fm-plain" disabled={busy}>
          <section className="fm-part">
            <h2>Who gets it</h2>
            <div className="fm-segmented" role="group" aria-label="Start from">
              {(['Campaign', 'Lead', 'Contact'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setSourceLabel('');
                    patch({
                      ...emptyPlan,
                      unsubscribe: services?.[0] || '',
                      audience: k === 'Lead' ? 'Lead' : 'Contact',
                    });
                  }}
                >
                  {k === 'Campaign' ? 'A campaign' : `One ${k.toLowerCase()}`}
                </button>
              ))}
            </div>
            <PickField
              key={kind}
              label={kind}
              value={sourceLabel}
              empty={`Choose a ${kind.toLowerCase()}`}
              placeholder={`Search ${kind.toLowerCase()}s`}
              search={findRecords(kind)}
              onPick={(o) => {
                setSourceLabel(o.label);
                patch({ source: o.id });
              }}
            />
            {kind === 'Campaign' && (
              <div className="fm-pair">
                <label className="fm-field">
                  <span>Members</span>
                  <select
                    value={plan.audience}
                    onChange={(e) =>
                      patch({
                        audience: e.target.value as SequencePlan['audience'],
                        first: '',
                        alternate: null,
                        followup: null,
                        last: null,
                      })
                    }
                  >
                    <option value="Contact">Contacts</option>
                    <option value="Lead">Leads</option>
                  </select>
                </label>
                <label className="fm-field">
                  <span>Member status</span>
                  <input
                    type="text"
                    placeholder="Any status"
                    value={plan.segment}
                    onChange={(e) => patch({ segment: e.target.value })}
                  />
                </label>
              </div>
            )}
          </section>

          <section className="fm-part">
            <h2>What they get</h2>
            {!designs.length && (
              <p className="is-warning">
                Create a template for {plan.audience} first. It needs a plain text version.
              </p>
            )}
            <ol className="fm-timeline">
              <li>
                <h3>Day 0</h3>
                <div className="fm-pair">
                  {step('first', 'First email', 'Choose a template')}
                  {step('alternate', 'Version B for half of them', 'No test')}
                </div>
              </li>
              <li>
                <h3>Day 3</h3>
                {step('followup', 'Follow-up', 'No follow-up')}
              </li>
              <li>
                <h3>Day 7</h3>
                {step('last', 'Last email', 'No last email')}
              </li>
              <li>
                <h3>Day 14</h3>
                <label className="fm-check">
                  <input
                    type="checkbox"
                    disabled={Boolean(plan.jobUrl)}
                    checked={plan.callTask}
                    onChange={(e) => patch({ callTask: e.target.checked })}
                  />
                  Create a call task
                </label>
              </li>
            </ol>
            <label className="fm-field">
              <span>Sender name and postal address</span>
              <input
                type="text"
                maxLength={300}
                placeholder="Northwind, 100 Market St, San Francisco"
                value={plan.footer}
                onChange={(e) => patch({ footer: e.target.value })}
              />
            </label>
            {services?.length === 0 ? (
              <p className="is-warning">
                In Salesforce Setup, turn on an Email Service for FairMailerUnsubscribe, with an active address that
                accepts mail from recipients.
              </p>
            ) : (
              <label className="fm-field">
                <span>Unsubscribe address</span>
                <select value={plan.unsubscribe} onChange={(e) => patch({ unsubscribe: e.target.value })}>
                  {services?.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className="fm-field">
              <span>Job page</span>
              <input
                type="url"
                placeholder="https://jobs.example.org/roles/12"
                value={plan.jobUrl || ''}
                onChange={(e) => patch({ jobUrl: e.target.value.trim(), callTask: false })}
              />
              <small>
                Optional. Adds a View job link. Your portal must report interest back to Salesforce, so test it first.
              </small>
            </label>
          </section>
        </fieldset>

        <aside className="fm-ticket" aria-label="Review and start">
          <label className="fm-field">
            <span>Run name</span>
            <input
              type="text"
              placeholder="Webinar follow-up"
              value={plan.run}
              maxLength={64}
              disabled={busy}
              onChange={(e) => patch({ run: e.target.value })}
            />
          </label>
          {summary ? (
            <>
              <h2>
                {summary.eligible.toLocaleString()} of {summary.scanned.toLocaleString()} eligible
              </h2>
              <p>
                From {summary.sender}.
                {summary.variantB > 0 &&
                  ` ${(summary.eligible - summary.variantB).toLocaleString()} get version A and ${summary.variantB.toLocaleString()} get version B.`}{' '}
                It stops when someone replies, responds to the campaign or opts out.
              </p>
              {summary.eligible > 0 && (
                <>
                  <label className="fm-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    I checked consent, the templates and the unsubscribe address. Send real email from Salesforce.
                  </label>
                  <button
                    type="button"
                    className="fm-btn fm-primary is-large"
                    disabled={!confirmed || busy}
                    onClick={() => void perform(start)}
                  >
                    Start sequence
                  </button>
                </>
              )}
              {summary.next && (
                <button type="button" className="fm-btn" disabled={busy} onClick={() => void perform(() => review(summary.next))}>
                  Skip to the next group
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className="fm-btn fm-primary is-large"
                disabled={
                  busy ||
                  !plan.source ||
                  !plan.first ||
                  !plan.run.trim() ||
                  !plan.unsubscribe ||
                  !plan.footer.trim()
                }
                onClick={() => void perform(() => review(cursor))}
              >
                {cursor ? 'Review next group' : 'Review audience'}
              </button>
              <p className="fm-note">A review does not send anything. Each one covers up to 200 members.</p>
            </>
          )}
          <p role={notice?.bad ? 'alert' : 'status'} className={notice?.bad ? 'is-warning' : ''}>
            {busy ? 'Checking Salesforce…' : notice?.text}
          </p>

          {plan.source && (
            <section className="fm-runs">
              <div className="fm-section-head">
                <h2>Earlier runs</h2>
                <button
                  type="button"
                  className="fm-link"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      clear();
                      await report();
                    })
                  }
                >
                  {rows ? 'Refresh' : 'Show'}
                </button>
              </div>
              {rows?.length === 0 && <p>No runs yet.</p>}
              {rows?.map((row, i) => (
                <div key={i} className="fm-run">
                  <strong>
                    {row.runName}
                    {row.variant && `, version ${row.variant}`}
                  </strong>
                  <span>
                    {row.outcome}
                    {row.reason && `, ${row.reason}`}. {count(row.members, 'person', 'people')}, {row.accepted} accepted.
                  </span>
                  {row.upcoming && <span>Next on {new Date(row.upcoming).toLocaleString()}</span>}
                  {row.outcome === 'Pending' &&
                    (stopping === row.runName ? (
                      <div className="fm-actions">
                        <button type="button" className="fm-btn" onClick={() => setStopping('')}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="fm-btn fm-danger"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              const n = await bridge.stopSequence(plan.source, stopping);
                              clear();
                              await report();
                              setNotice({ text: `Stopped the next steps for ${count(n, 'person', 'people')}.` });
                            })
                          }
                        >
                          Stop all next steps
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="fm-link"
                        disabled={busy}
                        onClick={() => {
                          clear();
                          setStopping(row.runName);
                        }}
                      >
                        Stop this run
                      </button>
                    ))}
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

const STATES: Record<string, string> = {
  Building: 'Preparing',
  Review: 'Ready to review',
  Dispatching: 'Sending',
  Waiting: 'Waiting for capacity',
};
const stateText = (s: string) => STATES[s] || s;

function Marketing({ templates }: { templates: TemplateRecord[] }) {
  const [plan, setPlan] = useState({
    source: '',
    audience: 'Contact',
    segment: '',
    first: '',
    run: '',
    footer: '',
    jobUrl: '',
    tracking: false,
  });
  const [sourceLabel, setSourceLabel] = useState('');
  const [summary, setSummary] = useState<Broadcast>();
  const [runs, setRuns] = useState<Broadcast['runs']>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [stopping, setStopping] = useState(false);

  const patch = (change: Partial<typeof plan>) => {
    setPlan((prev) => ({ ...prev, ...change }));
    setSummary(undefined);
    setConfirmed(false);
    setNotice('');
  };
  const perform = async (operation: 'list' | 'status' | 'build' | 'start' | 'stop', id?: string) => {
    setBusy(true);
    setNotice('');
    setConfirmed(false);
    setStopping(false);
    try {
      const result = await bridge.broadcast(
        operation,
        operation === 'build' ? plan : undefined,
        id,
        operation === 'start' ? summary?.review : undefined,
      );
      if (operation === 'list') return setRuns(result.runs || []);
      const complete =
        result?.plan &&
        ['test', 'live'].includes(result.plan.mode) &&
        [result.plan.scanned, result.plan.eligible, result.pending, result.accepted].every(Number.isInteger);
      setSummary(complete ? result : undefined);
      if (!complete)
        setNotice('This review is not complete. Update the FairMailer package, then open the broadcast again.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Check your marketing connection and permissions.');
    } finally {
      setBusy(false);
    }
  };

  const p = summary?.plan;
  const email = p && templates.find((t) => t.id === p.first);
  const test = p?.mode === 'test';
  const running = summary && ['Building', 'Dispatching', 'Waiting', 'Review'].includes(summary.state);
  const designs = designsFor(templates, plan.audience);

  return (
    <>
      <p className="fm-lead">
        Send one newsletter, appeal or job alert to up to 50,000 opted-in members. It uses its own FairMailer Marketing
        key and unsubscribe list. Large sends can take several days.
      </p>
      <div className="fm-split">
        {summary && p ? (
          <section className="fm-part" aria-label="Broadcast">
            <div className="fm-section-head">
              <h2>{p.run}</h2>
              <span className="fm-status is-draft">
                <i />
                {stateText(summary.state)}
              </span>
            </div>
            <dl className="fm-facts">
              <div>
                <dt>To</dt>
                <dd>
                  {p.audience === 'Lead' ? 'Leads' : 'Contacts'}
                  {p.segment ? ` with status ${p.segment}` : ''}
                </dd>
              </div>
              <div>
                <dt>From</dt>
                <dd>{p.sender}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{email?.name || 'Template not found'}</dd>
              </div>
              <div>
                <dt>Postal address</dt>
                <dd>{p.footer}</dd>
              </div>
              {p.jobUrl && (
                <div>
                  <dt>Job page</dt>
                  <dd>{p.jobUrl}</dd>
                </div>
              )}
              <div>
                <dt>Tracking</dt>
                <dd>{p.tracking ? 'Opens and links' : 'Off'}</dd>
              </div>
            </dl>
            {email && (
              <details>
                <summary>Read the message</summary>
                <div className="fm-details">
                  <strong>{email.subject}</strong>
                  <p className="fm-pre">{email.text}</p>
                </div>
              </details>
            )}
            <div className="fm-actions">
              <button
                type="button"
                className="fm-btn"
                disabled={busy}
                onClick={() => {
                  patch({ run: '' });
                  setStopping(false);
                }}
              >
                New broadcast
              </button>
              {running && !stopping && (
                <button type="button" className="fm-btn" disabled={busy} onClick={() => setStopping(true)}>
                  Stop broadcast
                </button>
              )}
            </div>
            {stopping && (
              <div className="fm-notice is-bad">
                <p>Emails that already left cannot be recalled.</p>
                <div className="fm-actions">
                  <button type="button" className="fm-btn" onClick={() => setStopping(false)}>
                    Keep sending
                  </button>
                  <button
                    type="button"
                    className="fm-btn fm-danger"
                    disabled={busy}
                    onClick={() => void perform('stop', summary.id)}
                  >
                    Stop now
                  </button>
                </div>
              </div>
            )}
          </section>
        ) : (
          <fieldset className="fm-plain" disabled={busy}>
            <section className="fm-part">
              <h2>Who gets it</h2>
              <PickField
                label="Active campaign"
                value={sourceLabel}
                empty="Choose a campaign"
                placeholder="Search campaigns"
                search={findRecords('Campaign')}
                onPick={(o) => {
                  setSourceLabel(o.label);
                  patch({ source: o.id });
                }}
              />
              <div className="fm-pair">
                <label className="fm-field">
                  <span>Members</span>
                  <select value={plan.audience} onChange={(e) => patch({ audience: e.target.value, first: '' })}>
                    <option value="Contact">Contacts</option>
                    <option value="Lead">Leads</option>
                  </select>
                </label>
                <label className="fm-field">
                  <span>Member status</span>
                  <input
                    type="text"
                    placeholder="Any status"
                    value={plan.segment}
                    onChange={(e) => patch({ segment: e.target.value })}
                  />
                </label>
              </div>
              <p className="fm-note">
                Members need a matching opted-in email in FairMailer, with no opt-out and no response yet.
              </p>
            </section>
            <section className="fm-part">
              <h2>What they get</h2>
              <label className="fm-field">
                <span>Email template</span>
                <select value={plan.first} onChange={(e) => patch({ first: e.target.value })}>
                  <option value="">
                    {designs.length ? 'Choose a template' : `No ${plan.audience} templates with plain text`}
                  </option>
                  {designs.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fm-field">
                <span>Sender name and postal address</span>
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Northwind, 100 Market St, San Francisco"
                  value={plan.footer}
                  onChange={(e) => patch({ footer: e.target.value })}
                />
              </label>
              <label className="fm-field">
                <span>Job page</span>
                <input
                  type="url"
                  placeholder="https://jobs.example.org/roles/12"
                  value={plan.jobUrl}
                  onChange={(e) => patch({ jobUrl: e.target.value })}
                />
                <small>Optional.</small>
              </label>
              <label className="fm-check">
                <input
                  type="checkbox"
                  checked={plan.tracking}
                  onChange={(e) => patch({ tracking: e.target.checked })}
                />
                <span>
                  Track opens and HTTPS links for 90 days
                  <small>Only with the recipient’s permission.</small>
                </span>
              </label>
            </section>
          </fieldset>
        )}

        <aside className="fm-ticket" aria-label="Review and send">
          {summary && p ? (
            <>
              <p className={test ? '' : 'is-warning'}>
                <strong>{test ? 'Test key. Nothing is delivered.' : 'Live key. This sends real email.'}</strong>
              </p>
              {summary.state === 'Building' ? (
                <p>We are preparing the audience. You can leave this page and come back from Recent broadcasts.</p>
              ) : (
                <>
                  <h2>{p.eligible.toLocaleString()} eligible</h2>
                  <progress
                    className="fm-progress"
                    aria-label="Processed audience"
                    max={Math.max(1, p.eligible)}
                    value={Math.max(0, p.eligible - summary.pending)}
                  />
                  <p>
                    From {count(p.scanned, 'member')}. {summary.accepted.toLocaleString()}{' '}
                    {test ? 'simulated' : 'accepted'}, {summary.pending.toLocaleString()} left,{' '}
                    {Math.max(0, p.eligible - summary.pending - summary.accepted).toLocaleString()} skipped or failed.
                  </p>
                  {Boolean(summary.sample?.length) && (
                    <details>
                      <summary>Sample records</summary>
                      <p className="fm-pre">{summary.sample.map((s) => s.Person__c).join('\n')}</p>
                    </details>
                  )}
                </>
              )}
              {summary.reason && <p className="is-warning">{summary.reason}</p>}
              {summary.state === 'Waiting' && (
                <p>We check for capacity every hour. Review failed rows in FairMailer Enrollments before you resubmit.</p>
              )}
              {summary.state === 'Review' && p.eligible > 0 && (
                <>
                  <label className="fm-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    I reviewed the audience, consent, message and postal address.{' '}
                    {test ? 'Run a simulation only.' : 'Send it for real.'}
                  </label>
                  <button
                    type="button"
                    className="fm-btn fm-primary is-large"
                    disabled={!confirmed || !email || busy}
                    onClick={() => void perform('start', summary.id)}
                  >
                    {test ? 'Start simulation' : 'Send broadcast'}
                  </button>
                </>
              )}
              <button type="button" className="fm-btn" disabled={busy} onClick={() => void perform('status', summary.id)}>
                Refresh progress
              </button>
            </>
          ) : (
            <>
              <label className="fm-field">
                <span>Broadcast name</span>
                <input
                  type="text"
                  maxLength={64}
                  placeholder="April donor update"
                  value={plan.run}
                  disabled={busy}
                  onChange={(e) => patch({ run: e.target.value })}
                />
              </label>
              <button
                type="button"
                className="fm-btn fm-primary is-large"
                disabled={busy || !plan.source || !plan.run.trim() || !plan.first || plan.footer.trim().length < 10}
                onClick={() => void perform('build')}
              >
                Prepare audience
              </button>
              <p className="fm-note">Preparing does not send anything.</p>
            </>
          )}
          <p role={notice ? 'alert' : 'status'} className={notice ? 'is-warning' : ''}>
            {busy ? 'Checking Salesforce…' : notice}
          </p>
          <section className="fm-runs">
            <div className="fm-section-head">
              <h2>Recent broadcasts</h2>
              <button type="button" className="fm-link" disabled={busy} onClick={() => void perform('list')}>
                {runs ? 'Refresh' : 'Show'}
              </button>
            </div>
            {runs?.length === 0 && <p>No broadcasts yet.</p>}
            {runs?.map((r) => (
              <button
                key={r.Id}
                type="button"
                className="fm-row-btn"
                disabled={busy}
                onClick={() => void perform('status', r.Id)}
              >
                <span>{r.Run__c}</span>
                <small>{stateText(r.State__c)}</small>
              </button>
            ))}
          </section>
        </aside>
      </div>
    </>
  );
}
