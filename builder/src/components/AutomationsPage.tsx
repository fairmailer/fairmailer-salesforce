import { useEffect, useRef, useState } from 'react';
import {
  flowXml,
  prioritizeRecipes,
  recipes,
  remapRecipe,
  starter,
  type Recipe,
} from '../data/automations';
import { describeTrigger, sentence, type Slot } from '../data/automationText';
import { preflight } from '../data/preflight';
import { verifiedSender } from '../data/statusText';
import { salesforceBridge, type Brand, type FlowOperation, type FlowState } from '../bridge/salesforceBridge';
import { isValidSlug } from '../compiler/compileEmail';
import type { StarterPreset } from '../data/starters';
import type { ConnectionInfo, MergeFieldOption, SObjectOption, TemplateRecord } from '../types/template';
import { Logo } from './AppHeader';
import { FieldPicker } from './FieldPicker';
import { FieldProvider, TokenField, TokenText } from './TokenField';
import { CopyButton, Dialog, EmailThumb, Status } from './ui';

const TIMINGS = [
  ['create', 'When created'],
  ['match', 'New or updated'],
  ['update', 'When it changes'],
  ['scheduled', 'Before a date'],
] as const;

type TextKey = 'object' | 'recipient' | 'name' | 'slug' | 'field' | 'value' | 'dateField';
const EDITORS: Record<Slot, [TextKey, string][]> = {
  object: [['object', 'Object API name']],
  field: [
    ['field', 'Field API name'],
    ['value', 'Equals'],
  ],
  value: [
    ['field', 'Field API name'],
    ['value', 'Equals'],
  ],
  dateField: [['dateField', 'Date field API name']],
  days: [],
  recipient: [['recipient', 'Email field API name']],
  name: [
    ['name', 'Template name'],
    ['slug', 'Template ID'],
  ],
};
const LISTS: Partial<Record<TextKey, string>> = {
  object: 'fm-objects',
  recipient: 'fm-emails',
  field: 'fm-paths',
  dateField: 'fm-dates',
};
const LINKS = ['Confirm', 'Reschedule', 'Cancel'] as const;
const BOOKABLE = ['Event', 'ServiceAppointment', 'Appointment__c'];
const RECIPIENT_NOTES: Record<string, string> = {
  'Event Who.Email': 'Uses the Contact in the Name field. Events without a Contact are skipped.',
  'Opportunity PrimaryContact.Email': 'Uses the primary contact role. Missing or opted-out contacts are skipped.',
  'Case Contact.Email': 'Uses the web email address when the contact has no email.',
};

const blank: Recipe = { ...recipes[0], slug: 'custom-email', name: 'Custom email', subject: '', body: '' };
const isType = (f: MergeFieldOption, ...types: string[]) => types.includes(f.type.toUpperCase());
const usesExampleFields = (r: Recipe) =>
  [r.object, r.recipient, r.timing === 'create' ? '' : r.field, r.timing === 'scheduled' ? r.dateField : ''].some((n) =>
    /__[cr]\b/.test(n),
  );

interface Pending {
  recipe: Recipe;
  sender: string;
}
/** What was open before the editor took over the screen, so coming back continues there. */
let session: (Pending & { picked: string | null }) | null = null;

function parsePending(raw?: string): Pending | null {
  if (!raw) return null;
  try {
    const { recipe, sender } = JSON.parse(raw) as Partial<Pending>;
    if ([recipe?.slug, recipe?.name, recipe?.object].every((v) => typeof v === 'string'))
      return { recipe: { ...recipes[0], ...recipe }, sender: typeof sender === 'string' ? sender : '' };
  } catch {
    // Saved state can be from an older version.
  }
  return null;
}

export function AutomationsPage({
  brand,
  onBrandChange,
  templates,
  objects,
  connection,
  standalone,
  primary,
  onDesign,
  onEditTemplate,
}: {
  brand: Brand;
  onBrandChange: (brand: Brand) => void;
  templates: TemplateRecord[];
  objects: SObjectOption[];
  connection: ConnectionInfo | null;
  standalone: boolean;
  primary?: string;
  onDesign: (preset: StarterPreset) => void;
  onEditTemplate: (tpl: TemplateRecord) => void;
}) {
  const list = prioritizeRecipes(primary);
  const [picked, setPicked] = useState<string | null>(session ? session.picked : list[0].slug);
  const [r, setR] = useState<Recipe>(session?.recipe ?? list[0]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [typedSender, setTypedSender] = useState<string | null>(session?.sender || null);
  const sender = typedSender ?? (brand.defaultSender?.trim() || verifiedSender(connection?.domains));
  const [xml, setXml] = useState('');
  const [status, setStatus] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [fields, setFields] = useState<MergeFieldOption[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(true);
  const [flow, setFlow] = useState<FlowState>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const detail = useRef<HTMLElement>(null);

  useEffect(() => {
    session = { recipe: r, sender: typedSender ?? '', picked };
  }, [r, typedSender, picked]);

  // An approval only covers the key it was given for.
  useEffect(() => setConfirmed(false), [connection?.keyKind, connection?.keyScope]);

  useEffect(() => {
    let active = true;
    setFields([]);
    setFieldsLoading(true);
    const timer = window.setTimeout(() => {
      salesforceBridge
        .getObjectFields(r.object)
        .then((found) => active && setFields(found))
        .catch(() => active && setFields([]))
        .finally(() => active && setFieldsLoading(false));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [r.object]);

  const saved = templates.find((t) => t.slug === r.slug);
  const synced = saved?.syncStatus === 'Synced' && saved.targetObject === r.object;
  const problems = preflight(
    saved ? { ...r, subject: saved.subject, body: saved.variables.map((v) => '{{' + v + '}}').join(' ') } : r,
    fields,
    sender.trim(),
    connection,
  );
  const running = flow?.status === 'Active';
  const canChange =
    confirmed && !busy && (running || (synced && !fieldsLoading && !problems.length && Boolean(connection?.keyKind)));

  const pending = parsePending(brand.pendingAutomation);
  const remember = (next: Pending | null) => {
    const pendingAutomation = next ? JSON.stringify(next) : '';
    onBrandChange({ ...brand, pendingAutomation });
    void salesforceBridge.savePendingAutomation(pendingAutomation).catch(() => {});
  };

  /** Any edit makes the earlier review and approval out of date. */
  const reset = () => {
    setFlow(undefined);
    setConfirmed(false);
    setXml('');
    setStatus('');
  };
  const open = (recipe: Recipe, id: string | null, from?: string) => {
    setPicked(id);
    setR({ ...recipe });
    setTypedSender(from || null);
    setSlot(null);
    reset();
    detail.current?.scrollIntoView({ block: 'nearest' });
  };
  const openBlank = (change: Partial<Recipe> = {}) => {
    let slug = blank.slug;
    for (let i = 2; templates.some((t) => t.slug === slug); i++) slug = `${blank.slug}-${i}`;
    open({ ...blank, ...change, slug }, null);
  };
  const patch = (change: Partial<Recipe>) => {
    setR(remapRecipe(r, change));
    reset();
  };
  const setTiming = (timing: string) => {
    setSlot(
      timing === 'scheduled' && !r.dateField ? 'dateField' : timing !== 'create' && !r.field ? 'field' : null,
    );
    patch({ timing, days: r.days || 1 });
  };

  const design = () => {
    if (!r.name.trim() || !isValidSlug(r.slug)) {
      setSlot('name');
      return setStatus('Add a template name and an ID with lowercase letters, numbers, - or _.');
    }
    if (!saved && (!r.subject.trim() || !r.body.trim())) return setStatus('Add a subject and a message.');
    if (
      !saved &&
      Object.values(r.appointmentLinks || {}).some(
        (url) => url?.trim() && !/^https:\/\/[^\s<>"{}]+\/[^\s<>"]*$/i.test(url.trim()),
      )
    )
      return setStatus('Use HTTPS booking links with a path, like https://booking.example.org/confirm.');
    remember({ recipe: r, sender });
    if (saved) onEditTemplate(saved);
    else onDesign(starter(r, brand));
  };

  const manage = async (operation: FlowOperation) => {
    const changing = operation === 'activate' || operation === 'deactivate';
    if (busy || (changing && (!confirmed || !flow))) return;
    setBusy(true);
    setStatus('Checking Salesforce…');
    setConfirmed(false);
    try {
      flowXml(r, sender.trim());
      const result = await salesforceBridge.manageFlow(
        operation,
        r,
        sender.trim(),
        changing ? flow : undefined,
        connection?.keyKind,
      );
      setFlow(result);
      setStatus(
        result.status === 'Missing'
          ? 'No Flow uses this template ID yet.'
          : result.status === 'Active'
            ? 'Salesforce confirmed that the Flow is active.'
            : 'The Flow is not active. Nothing sends yet.',
      );
      remember({ recipe: r, sender });
    } catch (error) {
      setFlow(undefined);
      setStatus(error instanceof Error ? error.message : 'Check Flow Builder before you try again.');
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    try {
      const data = flowXml(r, sender.trim());
      setXml(data);
      setStatus('');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/xml' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FM_' + r.slug.replace(/-/g, '_') + '.flow-meta.xml';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  const direct = fields.filter((f) => !f.apiName.includes('.'));
  const flowState = !flow || flow.status === 'Missing' ? 'Not created yet' : running ? 'Active' : 'Not active';
  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Automations</h1>
        <div className="fm-actions">
          <button type="button" className="fm-btn" onClick={() => setDrafting(true)}>
            Draft with AI
          </button>
          <button type="button" className="fm-btn is-outline" onClick={() => openBlank()}>
            New automation
          </button>
        </div>
      </div>

      {pending && pending.recipe.slug !== r.slug && (
        <div className="fm-notice">
          <p>You were setting up {pending.recipe.name}.</p>
          <div className="fm-actions">
            <button type="button" className="fm-btn" onClick={() => remember(null)}>
              Dismiss
            </button>
            <button
              type="button"
              className="fm-btn is-outline"
              onClick={() =>
                open(
                  pending.recipe,
                  recipes.some((p) => p.slug === pending.recipe.slug) ? pending.recipe.slug : null,
                  pending.sender,
                )
              }
            >
              Continue
            </button>
          </div>
        </div>
      )}

      <div className="fm-auto">
        <nav className="fm-auto-list" aria-label="Automations">
          {list.map((p) => (
            <button
              key={p.slug}
              type="button"
              disabled={busy}
              aria-pressed={picked === p.slug}
              onClick={() => open(p, p.slug)}
            >
              <strong>{p.name}</strong>
              <span>{describeTrigger(p)}</span>
            </button>
          ))}
        </nav>

        <section ref={detail} className="fm-auto-detail" aria-label="Selected automation">
          <fieldset className="fm-plain" disabled={busy}>
            <div className="fm-segmented" role="group" aria-label="Trigger">
              {TIMINGS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  disabled={r.cadence && id !== 'scheduled'}
                  aria-pressed={r.timing === id}
                  onClick={() => setTiming(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <p className="fm-sentence">
              {sentence(r).map((part, i) =>
                part.slot ? (
                  <button
                    key={i}
                    type="button"
                    aria-expanded={slot === part.slot}
                    onClick={() => setSlot(slot === part.slot ? null : part.slot!)}
                  >
                    {part.text}
                  </button>
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
            </p>

            {slot && (
              <form
                key={slot}
                className="fm-slot"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSlot(null);
                }}
              >
                {slot === 'days' ? (
                  <label className="fm-field">
                    <span>Days before</span>
                    <input
                      autoFocus
                      type="number"
                      min={1}
                      max={365}
                      value={r.days}
                      onChange={(e) => patch({ days: Number(e.target.value) })}
                    />
                  </label>
                ) : (
                  EDITORS[slot].map(([key, label], i) => (
                    <label key={key} className="fm-field">
                      <span>{label}</span>
                      <input
                        type="text"
                        autoFocus={i === (slot === 'value' ? 1 : 0)}
                        spellCheck={false}
                        list={LISTS[key]}
                        value={r[key]}
                        onChange={(e) => patch({ [key]: e.target.value })}
                      />
                    </label>
                  ))
                )}
                <button type="submit" className="fm-btn">
                  Done
                </button>
                {slot === 'recipient' && RECIPIENT_NOTES[`${r.object} ${r.recipient}`] && (
                  <p className="fm-note">{RECIPIENT_NOTES[`${r.object} ${r.recipient}`]}</p>
                )}
                <datalist id="fm-objects">
                  {objects.map((o) => (
                    <option key={o.apiName} value={o.apiName}>
                      {o.label}
                    </option>
                  ))}
                </datalist>
                <Options id="fm-emails" fields={fields.filter((f) => isType(f, 'EMAIL'))} />
                <Options id="fm-paths" fields={direct} />
                <Options id="fm-dates" fields={direct.filter((f) => isType(f, 'DATE', 'DATETIME'))} />
              </form>
            )}
            {usesExampleFields(r) && (
              <p className="fm-note">
                Names ending in __c or __r are examples. Select an underlined word to use the names from your org.
              </p>
            )}

            <div className="fm-flight">
              <div className="fm-flight-path" aria-hidden="true">
                <svg width="176" height="210" viewBox="0 0 176 210">
                  <path d="M12 6C8 92 26 164 74 168c34 3 42-36 16-42-28-6-38 40-6 50 26 8 44-20 50-52" />
                </svg>
                <Logo size={54} />
              </div>
              <FieldProvider fields={fields}>
                <div className="fm-letter">
                  <label>
                    <span>From</span>
                    <input
                      type="email"
                      aria-label="Sender address"
                      placeholder="Verified sender, like orders@example.org"
                      value={sender}
                      onChange={(e) => {
                        setTypedSender(e.target.value);
                        reset();
                      }}
                    />
                  </label>
                  <div>
                    <span aria-hidden="true">Subject</span>
                    {saved ? (
                      <p className="fm-bare is-strong">
                        <TokenText value={saved.subject} />
                      </p>
                    ) : (
                      <TokenField
                        className="fm-bare is-strong"
                        label="Subject"
                        placeholder="Add a subject"
                        value={r.subject}
                        onChange={(subject) => patch({ subject })}
                      />
                    )}
                  </div>
                  {saved ? (
                    <>
                      <p className="fm-letter-saved">
                        Uses your template {saved.name}
                        <Status status={saved.syncStatus} />
                      </p>
                      <EmailThumb html={saved.html} title={saved.name} />
                    </>
                  ) : (
                    <>
                      <TokenField
                        primary
                        multiline
                        className="fm-bare is-message"
                        label="Message"
                        placeholder="Write your message"
                        value={r.body}
                        onChange={(body) => patch({ body })}
                      />
                      {(fields.length > 0 || fieldsLoading) && <FieldPicker object={r.object} loading={fieldsLoading} />}
                    </>
                  )}
                </div>
              </FieldProvider>
            </div>

            <details className="fm-auto-options">
              <summary>More options</summary>
              <div className="fm-details">
                <label className="fm-check">
                  <input
                    type="checkbox"
                    checked={Boolean(r.tracking)}
                    onChange={(e) => patch({ tracking: e.target.checked })}
                  />
                  <span>
                    Track opens and HTTPS links for 90 days
                    <small>Only with the recipient’s permission.</small>
                  </span>
                </label>
                {!saved && ['payment-receipt', 'payment-reminder'].includes(r.slug) && (
                  <label className="fm-field">
                    <span>Amount to show</span>
                    <select value={r.amountField || ''} onChange={(e) => patch({ amountField: e.target.value })}>
                      <option value="">No amount</option>
                      {fields
                        .filter((f) => isType(f, 'CURRENCY', 'DOUBLE', 'INTEGER'))
                        .map((f) => (
                          <option key={f.apiName} value={f.apiName}>
                            {f.label}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {!saved &&
                  BOOKABLE.includes(r.object) &&
                  LINKS.map((label) => (
                    <label key={label} className="fm-field">
                      <span>{label} button link</span>
                      <input
                        type="text"
                        inputMode="url"
                        placeholder="https://booking.example.org/…"
                        value={r.appointmentLinks?.[label] || ''}
                        onChange={(e) =>
                          patch({ appointmentLinks: { ...r.appointmentLinks, [label]: e.target.value } })
                        }
                      />
                    </label>
                  ))}
                {r.object === 'Case' && (
                  <label className="fm-field">
                    <span>Email-to-Case address</span>
                    <input
                      type="email"
                      placeholder="support@example.org"
                      value={r.caseReplyTo || ''}
                      onChange={(e) => patch({ caseReplyTo: e.target.value })}
                    />
                    <small>Optional. Adds a Salesforce threading token to the subject, so replies join the case.</small>
                  </label>
                )}
              </div>
            </details>

            <div className="fm-auto-foot">
              <p>
                {saved && !synced
                  ? saved.targetObject === r.object
                    ? 'Save and sync this template before you activate the Flow.'
                    : `This template is for ${saved.targetObject || 'no object'}. Use another template ID for ${r.object}.`
                  : 'Nothing sends until the Flow is active in Salesforce.'}
              </p>
              <button type="button" className={`fm-btn ${synced ? 'is-outline' : 'fm-primary'}`} onClick={design}>
                {saved ? 'Review template' : 'Design the email'}
              </button>
            </div>

            <section className="fm-flow" aria-label="Salesforce Flow">
              <div className="fm-flow-head">
                <h2>Salesforce Flow</h2>
                <span className={`fm-status ${running ? 'is-synced' : ''}`}>
                  <i />
                  {flowState}
                </span>
              </div>

              {standalone ? (
                <p>Open FairMailer in Salesforce to create and activate this Flow.</p>
              ) : fieldsLoading ? (
                <p role="status">Checking Salesforce fields…</p>
              ) : problems.length ? (
                <>
                  <p>Fix these first:</p>
                  <ul className="fm-todo">
                    {problems.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Your fields and sender are ready. Create a draft, then test it in Flow Builder.</p>
              )}
              {['Lead', 'Case'].includes(r.object) && (
                <p>Check your active {r.object} auto-response rules, so people do not get two replies.</p>
              )}

              {flow?.versionId && (
                <>
                  <dl className="fm-facts">
                    <div>
                      <dt>Flow</dt>
                      <dd>
                        {flow.name}, version {flow.version}
                      </dd>
                    </div>
                    <div>
                      <dt>Sends</dt>
                      <dd>
                        {r.slug} from {sender}
                      </dd>
                    </div>
                    <div>
                      <dt>Key</dt>
                      <dd>
                        {connection?.keyKind === 'live'
                          ? 'Live, delivers real email'
                          : connection?.keyKind === 'test'
                            ? 'Test, simulates only'
                            : 'Not verified'}
                      </dd>
                    </div>
                  </dl>
                  {(running || synced) && (
                    <label className="fm-check">
                      <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                      {running
                        ? 'Stop future triggers. I will check scheduled actions separately.'
                        : 'I reviewed and tested this version in Flow Builder, and I allow it to send automatically.'}
                    </label>
                  )}
                  {!running && !synced && <p>Sync a template for {r.object} before you activate it.</p>}
                </>
              )}

              <div className="fm-actions">
                {flow?.versionId ? (
                  <button
                    type="button"
                    className={`fm-btn ${running ? 'is-outline' : 'fm-primary'}`}
                    disabled={!canChange}
                    onClick={() => void manage(running ? 'deactivate' : 'activate')}
                  >
                    {running ? 'Deactivate Flow' : 'Activate Flow'}
                  </button>
                ) : (
                  !standalone && (
                    <button
                      type="button"
                      className={`fm-btn ${synced ? 'fm-primary' : 'is-outline'}`}
                      disabled={fieldsLoading || problems.length > 0}
                      onClick={() => void manage('create')}
                    >
                      Create draft in Salesforce
                    </button>
                  )
                )}
                {!standalone && (
                  <button type="button" className="fm-btn" onClick={() => void manage('inspect')}>
                    Check Flow
                  </button>
                )}
                <button type="button" className="fm-btn" onClick={download}>
                  Download file
                </button>
              </div>
            </section>
          </fieldset>
          <p className="fm-auto-status" role="status">
            {status}
          </p>

          {xml && (
            <div className="fm-next">
              <h2>Next, in Salesforce</h2>
              <ol>
                <li>
                  Save and sync the email. The Flow finds it by the ID <code>{r.slug}</code>.
                </li>
                <li>
                  Deploy the file from <code>force-app/main/default/flows</code>.
                </li>
                <li>Debug it in a sandbox. Review opt-outs, fault handling and duplicate rules before you activate it.</li>
              </ol>
              <details>
                <summary>Download blocked? Copy the file</summary>
                <div className="fm-details">
                  <textarea readOnly aria-label="Draft Flow XML" rows={8} value={xml} onFocus={(e) => e.target.select()} />
                  <CopyButton value={xml} label="Copy XML" />
                </div>
              </details>
            </div>
          )}
        </section>
      </div>

      {drafting && (
        <DraftDialog
          onClose={() => setDrafting(false)}
          onDraft={(subject, body) => {
            setDrafting(false);
            openBlank({ subject, body });
            setStatus('Review the AI draft and confirm every detail before use.');
          }}
        />
      )}
    </main>
  );
}

function Options({ id, fields }: { id: string; fields: MergeFieldOption[] }) {
  return (
    <datalist id={id}>
      {fields.map((f) => (
        <option key={f.apiName} value={f.apiName}>
          {f.label}
        </option>
      ))}
    </datalist>
  );
}

function DraftDialog({ onClose, onDraft }: { onClose: () => void; onDraft: (subject: string, body: string) => void }) {
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const generate = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const draft = await salesforceBridge.draft(brief.trim());
      const [subject, ...body] = draft.trim().split(/\r?\n/);
      if (!body.join('').trim()) throw Error();
      onDraft(subject.replace(/^Subject:\s*/i, '').slice(0, 200), body.join('\n').trim());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Draft with AI"
      busy={busy}
      onClose={onClose}
      footer={
        <button type="button" className="fm-btn fm-primary" disabled={busy || !brief.trim()} onClick={() => void generate()}>
          {busy ? 'Drafting…' : 'Send brief to OpenAI'}
        </button>
      }
    >
      <label className="fm-field">
        <span>What should the email say?</span>
        <textarea
          autoFocus
          rows={4}
          maxLength={800}
          placeholder="A short, reassuring reply confirming a repair request"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
        />
      </label>
      <p>
        Leave out names, customer details and secrets. Only this brief goes to OpenAI, through the connection
        your admin set up. Provider charges may apply.
      </p>
      {failed && (
        <p role="alert" className="is-warning">
          AI is unavailable. Ask an admin to configure FairMailer_AI, or start from an automation in the list.
        </p>
      )}
    </Dialog>
  );
}
