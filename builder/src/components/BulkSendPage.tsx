import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { salesforceBridge } from '../bridge/salesforceBridge';
import { count, verifiedSender } from '../data/statusText';
import type {
  BulkDispatchResult,
  BulkPreviewResult,
  BulkRunStatus,
  ConnectionInfo,
  MergeFieldOption,
  SObjectOption,
  SavedAudience,
  TemplateRecord,
} from '../types/template';
import { SearchDialog } from './PickField';
import { ConfirmDialog } from './ui';

const OPERATORS = [
  ['=', 'is'],
  ['!=', 'is not'],
  ['>', 'is more than'],
  ['>=', 'is at least'],
  ['<', 'is less than'],
  ['<=', 'is at most'],
];
const SHARED: Record<string, [string, string]> = {
  org_ein: ['Tax ID or EIN', '12-3456789'],
  tax_year: ['Tax year', '2026'],
  event_date: ['Event date', 'Friday, March 12'],
  event_time: ['Event time', '6:30 PM'],
  event_place: ['Event place', 'The Glasshouse, 12 Harbor Street'],
};
const JOB_FIELDS = {
  jobSkill: 'Skill field on the job',
  jobLocation: 'Location field on the job',
  candidateSkill: 'Skill field on the person',
  candidateLocation: 'Location field on the person',
};

interface Rule {
  field: string;
  op: string;
  value: string;
}
const noRule: Rule = { field: '', op: '=', value: '' };
const noAudience = {
  email: '',
  /** The first condition is sent on its own, the rest go in `options`. */
  first: noRule,
  rules: [] as Rule[],
  consent: '',
  selection: '',
  ids: '',
  job: '',
};
type Audience = typeof noAudience;
/** What people picked by name, so the page can say it back to them. */
type Source = { kind: 'campaign' | 'opportunity' | 'list'; id: string; label: string };
const MAX_ROWS = 50_000;
const DEFAULT_MAPPING = {
  jobSkill: 'Skill__c',
  jobLocation: 'Location__c',
  candidateSkill: 'Skill__c',
  candidateLocation: 'Location__c',
};
const RUN_ENDED = ['Completed', 'Aborted', 'Failed'];

const newRun = () => 'bulk-' + crypto.randomUUID();
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function BulkSendPage({
  templates,
  objects,
  connection,
  standalone,
  defaultSender,
  taxId,
  onSetup,
  onTemplates,
  onCampaigns,
  onActivity,
}: {
  templates: TemplateRecord[];
  objects: SObjectOption[];
  connection: ConnectionInfo | null;
  standalone: boolean;
  defaultSender?: string;
  taxId?: string;
  onSetup: () => void;
  onTemplates: () => void;
  onCampaigns: () => void;
  onActivity: () => void;
}) {
  const synced = useMemo(() => templates.filter((t) => t.syncStatus === 'Synced'), [templates]);
  const [slug, setSlug] = useState(synced[0]?.slug || '');
  const template = synced.find((t) => t.slug === slug);
  const [extraObjects, setExtraObjects] = useState<SObjectOption[]>([]);
  const objectList = [...extraObjects, ...objects];
  const [object, setObject] = useState(synced[0]?.targetObject || objects[0]?.apiName || 'Contact');
  const [audience, setAudience] = useState<Audience>(noAudience);
  const [source, setSource] = useState<Source | null>(null);
  const [saved, setSaved] = useState<SavedAudience[]>([]);
  const [savedId, setSavedId] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [mapping, setMapping] = useState(DEFAULT_MAPPING);
  const [fields, setFields] = useState<MergeFieldOption[]>([]);
  const [searching, setSearching] = useState<'object' | Source['kind'] | null>(null);

  const [typedSender, setSender] = useState<string | null>(null);
  const sender = typedSender ?? (defaultSender || verifiedSender(connection?.domains));
  const [maxRows, setMaxRows] = useState<number | ''>(200);
  const [tracking, setTracking] = useState(false);
  const [attachPdf, setAttachPdf] = useState(false);
  const [runName, setRunName] = useState(newRun);
  const [shared, setShared] = useState<Record<string, string>>({});

  const annual = slug === 'annual-household-statement';
  const [statementYear, setYear] = useState(new Date().getFullYear() - 1);
  const [ledger, setLedger] = useState('Opportunity');
  const [approvedField, setApproved] = useState('FairMailer_Approved_Gift__c');

  const [busy, setBusy] = useState<'preview' | 'send' | null>(null);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState<{ signature: string; data: BulkPreviewResult } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<BulkDispatchResult | null>(null);
  const [progress, setProgress] = useState<BulkRunStatus | null>(null);
  const [stopping, setStopping] = useState(false);
  const outcome = useRef<HTMLDivElement>(null);

  const patch = (change: Partial<Audience>) => setAudience((prev) => ({ ...prev, ...change }));

  useEffect(() => {
    salesforceBridge
      .savedAudiences()
      .then((list) => Array.isArray(list) && setSaved(list))
      .catch(() => {});
  }, []);

  // A background run reports how many groups are done until it ends.
  const jobId = result?.jobId;
  const running = Boolean(jobId) && !RUN_ENDED.includes(progress?.state || '');
  useEffect(() => {
    if (!jobId || !running) return;
    let active = true;
    const check = () =>
      salesforceBridge
        .bulkRun(jobId)
        .then((next) => active && setProgress(next))
        .catch(() => {});
    void check();
    const timer = window.setInterval(check, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [jobId, running]);

  useEffect(() => {
    if (!slug && synced[0]) setSlug(synced[0].slug);
  }, [synced, slug]);

  useEffect(() => {
    let active = true;
    salesforceBridge
      .getObjectFields(object)
      .then((list) => active && setFields(Array.isArray(list) ? list : []))
      .catch(() => active && setFields([]));
    return () => {
      active = false;
    };
  }, [object]);

  // Statements always go to accounts that agreed to receive them.
  useEffect(() => {
    if (!annual) return;
    setObject('Account');
    setSource(null);
    setAudience({
      ...noAudience,
      email: 'FairMailer_Statement_Email__c',
      consent: 'FairMailer_Statement_Consent__c',
    });
  }, [annual]);

  /** Fields such as {{tax_year}} do not come from a record, so everyone gets the same value. */
  const sharedKeys = useMemo(
    () =>
      (template?.variables || []).filter(
        (v) =>
          v.trim() &&
          !v.includes('.') &&
          !(annual && ['tax_year', 'total_gifts', 'gift_lines'].includes(v.trim().toLowerCase())),
      ),
    [template, annual],
  );
  useEffect(() => {
    setShared((prev) => ({
      ...(taxId ? { org_ein: taxId } : {}),
      tax_year: String(new Date().getFullYear() - 1),
      ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v)),
    }));
  }, [sharedKeys, taxId]);

  const chooseObject = (next: string) => {
    setSearching(null);
    if (next === object) return;
    setObject(next);
    setSource(null);
    setSavedId('');
    setAudience(noAudience);
  };
  const know = (apiName: string, label: string) => {
    if (!objectList.some((o) => o.apiName === apiName))
      setExtraObjects((prev) => [{ apiName, label, isCustom: /__c$/i.test(apiName) }, ...prev]);
  };
  /** Campaigns and opportunities bring their own object. Without them it would mean every member or contact role. */
  const clearSource = () => {
    if (source?.kind === 'list') patch({ selection: '' });
    else chooseObject(template?.targetObject || objects[0]?.apiName || 'Contact');
    setSource(null);
  };
  const pickSource = (kind: Source['kind'], option: { id: string; label: string }) => {
    setSearching(null);
    setSavedId('');
    if (kind === 'list') {
      patch({ selection: option.id, ids: '' });
    } else {
      const [api, label, field] =
        kind === 'campaign'
          ? ['CampaignMember', 'Campaign Member', 'CampaignId']
          : ['OpportunityContactRole', 'Opportunity Contact Role', 'OpportunityId'];
      know(api, label);
      setObject(api);
      setAudience({ ...noAudience, email: 'Contact.Email', first: { field, op: '=', value: option.id } });
    }
    setSource({ kind, id: option.id, label: option.label });
  };
  const applySaved = (id: string) => {
    setSavedId(id);
    setSavedNote(null);
    const entry = saved.find((a) => a.id === id);
    if (!entry) {
      setSource(null);
      setAudience(noAudience);
      return;
    }
    try {
      const { audience: kept, source: from, mapping: fieldMap } = JSON.parse(entry.settings);
      know(entry.object, entry.object);
      setObject(entry.object);
      setSource(from || null);
      setAudience({ ...noAudience, ...kept });
      setMapping({ ...DEFAULT_MAPPING, ...fieldMap });
    } catch {
      setSavedNote({ text: 'This audience could not be read. Save it again.', bad: true });
    }
  };
  const keep = async (work: () => Promise<SavedAudience[]>, name: string, done: string) => {
    try {
      const list = await work();
      setSaved(list);
      setSavedId(list.find((a) => a.mine && a.name === name && a.object === object)?.id || '');
      setSavedName(null);
      setSavedNote({ text: done });
    } catch (e) {
      setSavedNote({ text: message(e, 'Salesforce could not save this audience.'), bad: true });
    }
  };

  const { first, rules, ids, selection, job, consent, email } = audience;
  const options = JSON.stringify({
    consent,
    rules,
    selection: selection.trim() || undefined,
    ...(job.trim() ? { job: job.trim(), ...mapping } : {}),
    ...(annual ? { statementYear, ledger, approvedField } : {}),
    ids: ids.trim() ? ids.trim().split(/[\s,;]+/) : undefined,
  });
  const signature = JSON.stringify([
    object,
    email,
    first,
    maxRows,
    options,
    slug,
    connection?.keyKind,
    sender,
    runName,
    attachPdf,
    tracking,
    shared,
  ]);
  // A preview only counts for the exact choices it was made with.
  const preview = reviewed?.signature === signature ? reviewed.data : null;
  useEffect(() => {
    setConfirmed(false);
    setError('');
    setReviewed(null);
  }, [signature]);
  useEffect(() => {
    if (preview) outcome.current?.focus({ preventScroll: true });
    if (preview || result || error) outcome.current?.scrollIntoView({ block: 'nearest' });
  }, [preview, result, error]);

  const validLimit = typeof maxRows === 'number' && Number.isInteger(maxRows) && maxRows >= 1 && maxRows <= MAX_ROWS;
  const testMode = standalone || connection?.keyKind === 'test';
  const reason = !template
    ? 'Choose a synced template before sending.'
    : !/^[^@\s]+@[^@\s]+$/.test(sender.trim())
      ? 'Enter a verified sender address.'
      : !/^[a-zA-Z0-9_-]{2,48}$/.test(runName.trim())
        ? 'Use 2 to 48 letters, numbers, - or _ in the run name.'
        : sharedKeys.some((k) => !shared[k]?.trim())
          ? 'Fill in the values that every email shares.'
          : '';
  const filterCount = [first.field, consent, selection, ids, job, ...rules.map((r) => r.field)].filter((v) =>
    v.trim(),
  ).length;
  const chosenSaved = saved.find((a) => a.id === savedId);
  const objectLabel = objectList.find((o) => o.apiName === object)?.label || object;
  const request = {
    options,
    filterField: first.field.trim(),
    filterOp: first.op,
    filterValue: first.value.trim(),
  };

  const runPreview = async () => {
    if (!validLimit) return;
    setBusy('preview');
    setError('');
    setResult(null);
    setConfirmed(false);
    try {
      const data = await salesforceBridge.previewBulk({
        ...request,
        objectApiName: object,
        emailFieldPath: email.trim(),
        maxRows,
      });
      setReviewed({ signature, data });
    } catch (e) {
      setError(message(e, 'The recipients could not load.'));
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!preview || !confirmed || !validLimit || reason || !preview.eligible) return;
    setBusy('send');
    setError('');
    try {
      const values = Object.fromEntries(sharedKeys.map((k) => [k, (shared[k] || '').trim()]).filter(([, v]) => v));
      const res = await salesforceBridge.dispatchBulk({
        ...request,
        objectApiName: preview.objectApiName,
        emailFieldPath: email.trim() || preview.emailFieldPath,
        staticVariables: Object.keys(values).length ? values : undefined,
        sender: sender.trim(),
        templateSlug: slug,
        runName: runName.trim(),
        maxRows,
        attachPdf,
        tracking,
        confirmed: true,
        review: preview.review,
      });
      setProgress(null);
      setResult(res);
      setRunName(newRun());
      salesforceBridge.toast(
        res.failed ? 'warning' : 'success',
        res.failed ? 'Review bulk send issues' : testMode ? 'Simulation complete' : 'Bulk send submitted',
        res.jobId
          ? `${count(res.totalSubmitted, 'email')} will send in the background (${res.runName}).`
          : `${res.accepted} accepted, ${res.deferred} deferred, ${res.failed} failed (${res.runName}).`,
      );
    } catch (e) {
      setError(message(e, 'The send failed. Check Activity before you try again.'));
    } finally {
      setBusy(null);
    }
  };

  const ruleRow = (rule: Rule, label: string, onChange: (next: Rule) => void, onRemove?: () => void) => (
    <div className="fm-rule">
      <input
        className="fm-input"
        aria-label={`${label} field`}
        placeholder="Field"
        list="fm-bulk-fields"
        spellCheck={false}
        value={rule.field}
        onChange={(e) => onChange({ ...rule, field: e.target.value })}
      />
      <div className="fm-field">
        <select
          aria-label={`${label} comparison`}
          value={rule.op}
          onChange={(e) => onChange({ ...rule, op: e.target.value })}
        >
          {OPERATORS.map(([op, text]) => (
            <option key={op} value={op}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <input
        className="fm-input"
        aria-label={`${label} value`}
        placeholder="Value"
        value={rule.value}
        onChange={(e) => onChange({ ...rule, value: e.target.value })}
      />
      {onRemove && (
        <button type="button" className="fm-btn fm-icon" aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}>
          <X size={16} />
        </button>
      )}
    </div>
  );

  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Bulk send</h1>
        {!standalone && (
          <button type="button" className="fm-btn" onClick={onCampaigns}>
            Campaigns
          </button>
        )}
      </div>
      <p className="fm-lead">
        {standalone
          ? 'Sample recipients only. Nothing leaves this preview.'
          : 'Send one operational email to up to 50,000 Salesforce records. Use campaigns for promotions.'}
      </p>

      <div className="fm-split">
        <fieldset className="fm-plain" disabled={Boolean(busy)}>
          <section className="fm-part">
            <h2>Who gets it</h2>
            {!annual && saved.length > 0 && (
              <label className="fm-field">
                <span>Saved audience</span>
                <select value={savedId} onChange={(e) => applySaved(e.target.value)}>
                  <option value="">None</option>
                  {saved.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({objectList.find((o) => o.apiName === a.object)?.label || a.object})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="fm-pair">
              <label className="fm-field">
                <span>Salesforce object</span>
                <select
                  disabled={annual}
                  value={object}
                  onChange={(e) => (e.target.value === '__search' ? setSearching('object') : chooseObject(e.target.value))}
                >
                  {!objectList.some((o) => o.apiName === object) && <option value={object}>{object}</option>}
                  {objectList.map((o) => (
                    <option key={o.apiName} value={o.apiName}>
                      {o.label}
                      {o.isCustom ? ` (${o.apiName})` : ''}
                    </option>
                  ))}
                  <option value="__search">Search all objects…</option>
                </select>
              </label>
              <label className="fm-field">
                <span>Email field</span>
                <input
                  type="text"
                  list="fm-bulk-emails"
                  spellCheck={false}
                  placeholder="Found automatically"
                  value={email}
                  onChange={(e) => patch({ email: e.target.value })}
                />
              </label>
              <label className="fm-field">
                <span>Record limit</span>
                <input
                  type="number"
                  aria-invalid={!validLimit}
                  min={1}
                  max={MAX_ROWS}
                  value={maxRows}
                  onChange={(e) => setMaxRows(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </label>
            </div>
            {!validLimit && (
              <p role="alert" className="is-warning">
                Enter a whole number from 1 to 50,000.
              </p>
            )}
            {!annual &&
              (source ? (
                <p className="fm-picked">
                  {source.kind === 'campaign' ? 'Members of' : source.kind === 'opportunity' ? 'Contact roles on' : 'Records in'}{' '}
                  <strong>{source.label}</strong>
                  <button type="button" className="fm-link" onClick={clearSource}>
                    Remove
                  </button>
                </p>
              ) : (
                <div className="fm-from">
                  <span>Or choose from</span>
                  <button type="button" className="fm-btn is-outline" onClick={() => setSearching('list')}>
                    List view or report
                  </button>
                  <button type="button" className="fm-btn is-outline" onClick={() => setSearching('campaign')}>
                    Campaign
                  </button>
                  <button type="button" className="fm-btn is-outline" onClick={() => setSearching('opportunity')}>
                    Opportunity contacts
                  </button>
                </div>
              ))}

            <details>
              <summary>Filters{filterCount > 0 && ` (${filterCount})`}</summary>
              <div className="fm-details">
                <p className="fm-note">A record must match every condition.</p>
                {ruleRow(first, 'Filter', (next) => {
                  if (source && source.kind !== 'list') setSource(null);
                  patch({ first: next });
                })}
                {rules.map((rule, i) => (
                  <div key={i}>
                    {ruleRow(
                      rule,
                      `Condition ${i + 2}`,
                      (next) => patch({ rules: rules.map((x, j) => (i === j ? next : x)) }),
                      () => patch({ rules: rules.filter((_, j) => i !== j) }),
                    )}
                  </div>
                ))}
                {rules.length < 6 && (
                  <button type="button" className="fm-link" onClick={() => patch({ rules: [...rules, noRule] })}>
                    Add a condition
                  </button>
                )}
                <label className="fm-field">
                  <span>Consent checkbox field</span>
                  <input
                    type="text"
                    list="fm-bulk-fields"
                    spellCheck={false}
                    placeholder="Candidate__r.Consent__c"
                    value={consent}
                    onChange={(e) => patch({ consent: e.target.value })}
                  />
                  <small>Use this when the object has no opt-out field.</small>
                </label>
                <label className="fm-field">
                  <span>Only these record IDs</span>
                  <textarea
                    rows={2}
                    spellCheck={false}
                    placeholder="Up to 2,000 IDs"
                    disabled={source?.kind === 'list'}
                    value={ids}
                    onChange={(e) => patch({ ids: e.target.value })}
                  />
                </label>
                <details>
                  <summary>Match people to a job</summary>
                  <div className="fm-details">
                    <p className="fm-note">
                      Skill and location must match exactly. To promote a job, use an opted-in campaign.
                    </p>
                    <label className="fm-field">
                      <span>Job record ID</span>
                      <input type="text" spellCheck={false} value={job} onChange={(e) => patch({ job: e.target.value })} />
                    </label>
                    <div className="fm-pair">
                      {(Object.keys(JOB_FIELDS) as (keyof typeof JOB_FIELDS)[]).map((k) => (
                        <label key={k} className="fm-field">
                          <span>{JOB_FIELDS[k]}</span>
                          <input
                            type="text"
                            spellCheck={false}
                            value={mapping[k]}
                            onChange={(e) => setMapping({ ...mapping, [k]: e.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </details>
              </div>
            </details>
            {!annual &&
              (savedName === null ? (
                <div className="fm-picked">
                  <button
                    type="button"
                    className="fm-link"
                    disabled={Boolean(ids.trim())}
                    onClick={() => {
                      setSavedNote(null);
                      setSavedName(chosenSaved?.mine ? chosenSaved.name : source?.label.slice(0, 80) || '');
                    }}
                  >
                    Save this audience
                  </button>
                  {chosenSaved?.mine && (
                    <button
                      type="button"
                      className="fm-link"
                      onClick={() =>
                        void keep(() => salesforceBridge.removeAudience(chosenSaved.id), '', `Deleted ${chosenSaved.name}.`)
                      }
                    >
                      Delete saved audience
                    </button>
                  )}
                  <span role="status" className={`fm-note ${savedNote?.bad ? 'is-warning' : ''}`}>
                    {ids.trim() ? 'Pasted IDs cannot be saved.' : savedNote?.text}
                  </span>
                </div>
              ) : (
                <form
                  className="fm-keep"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = savedName.trim();
                    if (!name) return;
                    const settings = JSON.stringify({ audience: { ...audience, ids: '' }, source, mapping });
                    void keep(() => salesforceBridge.saveAudience(name, object, settings), name, `Saved ${name}. Everyone who sends can use it.`);
                  }}
                >
                  <input
                    autoFocus
                    className="fm-input"
                    aria-label="Audience name"
                    placeholder="Audience name"
                    maxLength={80}
                    value={savedName}
                    onChange={(e) => setSavedName(e.target.value)}
                  />
                  <button type="submit" className="fm-btn is-outline" disabled={!savedName.trim()}>
                    Save
                  </button>
                  <button type="button" className="fm-btn" onClick={() => setSavedName(null)}>
                    Cancel
                  </button>
                </form>
              ))}
            <datalist id="fm-bulk-emails">
              {fields
                .filter((f) => f.type.toUpperCase() === 'EMAIL')
                .map((f) => (
                  <option key={f.apiName} value={f.apiName}>
                    {f.label}
                  </option>
                ))}
            </datalist>
            <datalist id="fm-bulk-fields">
              {fields
                .filter((f) => !f.apiName.includes('.'))
                .map((f) => (
                  <option key={f.apiName} value={f.apiName}>
                    {f.label}
                  </option>
                ))}
            </datalist>
          </section>

          <section className="fm-part">
            <h2>What they get</h2>
            <div className="fm-pair">
              <label className="fm-field">
                <span>Email template</span>
                <select disabled={!synced.length} value={slug} onChange={(e) => setSlug(e.target.value)}>
                  {!synced.length && <option value="">No synced templates</option>}
                  {synced.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                      {synced.some((o) => o !== t && o.name === t.name) ? ` (${t.slug})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fm-field">
                <span>Verified sender</span>
                <input
                  type="email"
                  placeholder="hello@example.org"
                  value={sender}
                  onChange={(e) => setSender(e.target.value)}
                />
              </label>
            </div>
            {!synced.length && (
              <p>
                Bulk send uses templates that are synced to FairMailer.{' '}
                <button type="button" className="fm-link" onClick={onTemplates}>
                  Go to templates
                </button>
              </p>
            )}
            {annual && (
              <>
                <div className="fm-pair">
                  <label className="fm-field">
                    <span>Gift records</span>
                    <select value={ledger} onChange={(e) => setLedger(e.target.value)}>
                      <option value="Opportunity">NPSP won opportunities</option>
                      <option value="GiftTransaction">Agentforce Nonprofit paid gifts</option>
                    </select>
                  </label>
                  <label className="fm-field">
                    <span>Calendar year</span>
                    <input type="number" value={statementYear} onChange={(e) => setYear(Number(e.target.value))} />
                  </label>
                  <label className="fm-field">
                    <span>Approved gift checkbox</span>
                    <input
                      type="text"
                      spellCheck={false}
                      value={approvedField}
                      onChange={(e) => setApproved(e.target.value)}
                    />
                  </label>
                </div>
                <p className="fm-note">
                  Each account gets one statement. Use reconciled gifts in one currency, and check the amounts
                  against your report. Accounts without approved gifts are skipped.
                </p>
              </>
            )}
            {sharedKeys.length > 0 && (
              <div className="fm-pair">
                {sharedKeys.map((key) => (
                  <label key={key} className="fm-field">
                    <span title={key}>{SHARED[key]?.[0] || key.replace(/_/g, ' ')}</span>
                    <input
                      type="text"
                      placeholder={SHARED[key]?.[1] || 'Same value in every email'}
                      value={shared[key] || ''}
                      onChange={(e) => setShared((prev) => ({ ...prev, [key]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>
            )}
            <label className="fm-check">
              <input type="checkbox" checked={tracking} onChange={(e) => setTracking(e.target.checked)} />
              <span>
                Track opens and HTTPS links for 90 days
                <small>Only with the recipient’s permission.</small>
              </span>
            </label>
            <label className="fm-check">
              <input type="checkbox" checked={attachPdf} onChange={(e) => setAttachPdf(e.target.checked)} />
              <span>
                Attach a PDF summary
                <small>Sends each email on its own.</small>
              </span>
            </label>
            <details>
              <summary>Run name</summary>
              <div className="fm-details">
                <label className="fm-field">
                  <span>Name</span>
                  <input type="text" spellCheck={false} value={runName} onChange={(e) => setRunName(e.target.value)} />
                  <small>Use a new name for each send. Keep the same name to retry a batch.</small>
                </label>
              </div>
            </details>
          </section>
        </fieldset>

        <aside className="fm-ticket" aria-label="Send summary">
          <dl className="fm-facts">
            <div>
              <dt>To</dt>
              <dd>
                {source ? `${source.label}${source.kind === 'campaign' ? ' members' : source.kind === 'opportunity' ? ' contacts' : ''}` : `${objectLabel} records`}
                {validLimit && `, up to ${maxRows.toLocaleString()}`}
              </dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{template?.name || 'Not chosen'}</dd>
            </div>
            <div>
              <dt>From</dt>
              <dd>{sender.trim() || 'Not chosen'}</dd>
            </div>
            <div>
              <dt>Key</dt>
              <dd>
                {testMode ? (
                  'Test, simulates only'
                ) : connection?.keyKind === 'live' ? (
                  'Live, sends real email'
                ) : !connection ? (
                  'Checking…'
                ) : (
                  <button type="button" className="fm-link" onClick={onSetup}>
                    Check connection
                  </button>
                )}
              </dd>
            </div>
          </dl>

          {!preview && (
            <>
              <button
                type="button"
                className="fm-btn fm-primary is-large"
                disabled={Boolean(busy) || !validLimit}
                onClick={() => void runPreview()}
              >
                {busy === 'preview' ? 'Checking recipients…' : 'Preview recipients'}
              </button>
              <p className="fm-note">A preview does not send anything.</p>
            </>
          )}

          <div ref={outcome} tabIndex={-1} aria-live="polite" className="fm-ticket-outcome">
            {error && (
              <p role="alert" className="is-warning">
                {error}
              </p>
            )}
            {preview && (
              <>
                <h2>
                  {preview.eligible.toLocaleString()} eligible {preview.eligible === 1 ? 'recipient' : 'recipients'}
                </h2>
                <p>
                  From {count(preview.scanned, 'record')} by {preview.emailFieldPath}.
                  {preview.skippedBlank > 0 && ` Skipped ${count(preview.skippedBlank, 'missing or invalid address', 'missing or invalid addresses')}.`}
                  {preview.optOutField && ' People who opted out are left out.'}
                </p>
                {preview.background && (
                  <p>
                    This run sends in groups in the background. Each group is checked for opt-outs again right before it goes.
                  </p>
                )}
                {!testMode && typeof connection?.remaining === 'number' && preview.eligible > connection.remaining && (
                  <p role="alert" className="is-warning">
                    Your plan has {count(connection.remaining, 'email')} left. The rest will not send.
                  </p>
                )}
                {preview.sample.length > 0 && (
                  <ul className="fm-people" aria-label="Sample recipients" tabIndex={0}>
                    {preview.sample.map((row) => (
                      <li key={row.id}>
                        <strong>
                          {row.label} {row.statement}
                        </strong>
                        <span>{row.email}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {!preview.eligible ? (
                  <p>Check the email field and the filters, then preview again.</p>
                ) : reason ? (
                  <p role="alert" className="is-warning">
                    {reason}
                  </p>
                ) : (
                  <label className="fm-check">
                    <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                    <span>
                      These recipients expect this operational email
                      <small>{testMode ? 'Test mode does not reach inboxes.' : 'This sends real email.'}</small>
                    </span>
                  </label>
                )}
                <button
                  type="button"
                  className="fm-btn fm-primary is-large"
                  disabled={Boolean(busy) || Boolean(reason) || !preview.eligible || !confirmed}
                  onClick={() => void send()}
                >
                  {busy === 'send'
                    ? 'Sending…'
                    : `${testMode ? 'Simulate' : 'Send'} ${count(preview.eligible, 'email')}`}
                </button>
              </>
            )}
            {result?.jobId && (
              <div role="status" className="fm-result">
                <h2>
                  {running
                    ? `Sending ${count(result.totalSubmitted, 'email')}`
                    : progress?.state === 'Completed' ? 'Run finished' : 'Run stopped'}
                </h2>
                <progress
                  aria-label="Groups sent"
                  max={Math.max(progress?.total || 0, 1)}
                  value={progress?.done || 0}
                />
                <p>
                  {running
                    ? progress?.total
                      ? `${progress.done} of ${count(progress.total, 'group')} done. You can leave this page. Salesforce notifies you at the end.`
                      : 'Waiting for Salesforce to start. You can leave this page.'
                    : progress?.state === 'Completed'
                      ? progress.errors ? `${count(progress.errors, 'group')} could not send.` : 'Every group was processed.'
                      : 'Emails that already went out cannot be recalled.'}
                </p>
                <div className="fm-actions">
                  <button type="button" className="fm-btn is-outline" onClick={onActivity}>
                    Open Activity
                  </button>
                  {running && (
                    <button type="button" className="fm-btn" onClick={() => setStopping(true)}>
                      Stop
                    </button>
                  )}
                </div>
                <small>{result.runName}</small>
              </div>
            )}
            {result && !result.jobId && (
              <div role="status" className="fm-result">
                <h2>{result.accepted.toLocaleString()} accepted</h2>
                <p className={result.failed ? 'is-warning' : ''}>
                  {[
                    result.deferred && `${result.deferred.toLocaleString()} queued for later`,
                    result.failed && `${result.failed.toLocaleString()} failed`,
                    result.skipped && `${result.skipped.toLocaleString()} skipped`,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Nothing failed or was skipped'}
                  .
                </p>
                <small>{result.runName}</small>
              </div>
            )}
          </div>
        </aside>
      </div>

      {searching === 'object' && (
        <SearchDialog
          title="Choose an object"
          placeholder="Search all objects"
          search={async (term) =>
            (await salesforceBridge.searchObjects(term)).map((o) => ({ id: o.apiName, label: o.label, detail: o.apiName }))
          }
          onClose={() => setSearching(null)}
          onPick={(o) => {
            know(o.id, o.label);
            chooseObject(o.id);
          }}
        />
      )}
      {searching && searching !== 'object' && (
        <SearchDialog
          title={
            searching === 'campaign'
              ? 'Choose a campaign'
              : searching === 'opportunity' ? 'Choose an opportunity' : 'Choose a list view or report'
          }
          placeholder={
            searching === 'campaign'
              ? 'Search campaigns'
              : searching === 'opportunity' ? 'Search opportunities' : `Search ${objectLabel} list views and reports`
          }
          search={async (term) => {
            if (searching === 'list') return salesforceBridge.searchSources(object, term);
            if (searching === 'opportunity')
              return (await salesforceBridge.searchRecords('Opportunity', term)).map((o) => ({
                id: o.id,
                label: o.label,
                detail: o.subtitle,
              }));
            return (await salesforceBridge.searchCampaigns(term)).map((c) => ({
              id: c.id,
              label: c.name,
              detail: [c.status, count(c.members, 'member')].filter(Boolean).join(', '),
            }));
          }}
          onClose={() => setSearching(null)}
          onPick={(option) => pickSource(searching, option)}
        />
      )}
      {stopping && jobId && (
        <ConfirmDialog
          ask={{
            title: 'Stop this run?',
            body: 'Groups that have not started will not send. Emails that already went out cannot be recalled.',
            action: 'Stop run',
            danger: true,
            onConfirm: () => void salesforceBridge.bulkRun(jobId, true).then(setProgress, (e) => setError(message(e, 'The run could not stop. Try again.'))),
          }}
          onClose={() => setStopping(false)}
        />
      )}
    </main>
  );
}
