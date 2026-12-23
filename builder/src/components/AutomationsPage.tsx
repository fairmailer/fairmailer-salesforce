import { useEffect, useRef, useState } from 'react';
import { flowXml, recipes, starter, type Recipe } from '../data/automations';
import { describeTrigger, sentence, type Slot } from '../data/automationText';
import { salesforceBridge, type Brand } from '../bridge/salesforceBridge';
import { isValidSlug } from '../compiler/compileEmail';
import type { StarterPreset } from '../data/starters';
import type { MergeFieldOption, SObjectOption } from '../types/template';
import { Logo } from './AppHeader';
import { FieldPicker } from './FieldPicker';
import { FieldProvider, TokenField } from './TokenField';
import { CopyButton, Dialog } from './ui';

const TIMINGS = [
  ['create', 'When created'],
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

const blank: Recipe = { ...recipes[0], slug: 'custom-email', name: 'Custom email', subject: '', body: '' };
const usesExampleFields = (r: Recipe) =>
  [r.object, r.recipient, r.timing === 'create' ? '' : r.field, r.timing === 'scheduled' ? r.dateField : ''].some((n) =>
    /__[cr]\b/.test(n),
  );

export function AutomationsPage({
  brand,
  slugs,
  objects,
  onDesign,
}: {
  brand: Brand;
  slugs: string[];
  objects: SObjectOption[];
  onDesign: (preset: StarterPreset) => void;
}) {
  const [picked, setPicked] = useState<string | null>(recipes[0].slug);
  const [r, setR] = useState<Recipe>(recipes[0]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [sender, setSender] = useState('');
  const [xml, setXml] = useState('');
  const [status, setStatus] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [fields, setFields] = useState<MergeFieldOption[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const detail = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    setFieldsLoading(true);
    const timer = window.setTimeout(() => {
      salesforceBridge
        .getObjectFields(r.object)
        .then((list) => active && setFields(list))
        .catch(() => active && setFields([]))
        .finally(() => active && setFieldsLoading(false));
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [r.object]);

  const open = (recipe: Recipe, id: string | null) => {
    setPicked(id);
    setR({ ...recipe });
    setSlot(null);
    setXml('');
    setStatus('');
    detail.current?.scrollIntoView({ block: 'nearest' });
  };
  const patch = (change: Partial<Recipe>) => {
    setR((prev) => ({ ...prev, ...change }));
    setXml('');
    setStatus('');
  };
  const setTiming = (timing: string) => {
    setSlot(timing === 'update' && !r.field ? 'field' : timing === 'scheduled' && !r.dateField ? 'dateField' : null);
    patch({ timing, days: r.days || 1 });
  };

  const design = () => {
    if (!r.name.trim() || !isValidSlug(r.slug)) {
      setSlot('name');
      setStatus('Add a template name and an ID with lowercase letters, numbers, - or _.');
      return;
    }
    if (!r.subject.trim() || !r.body.trim()) return setStatus('Add a subject and a message.');
    if (slugs.includes(r.slug)) {
      setSlot('name');
      setStatus('That template ID is in use. Open the saved template, or choose another ID here.');
      return;
    }
    onDesign(starter(r, brand));
  };
  const download = () => {
    if (!sender.trim()) return setStatus('Add a verified sender in From.');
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

  const paths = fields.map((f) => f.apiName);
  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Automations</h1>
        <div className="fm-actions">
          <button type="button" className="fm-btn" onClick={() => setDrafting(true)}>
            Draft with AI
          </button>
          <button type="button" className="fm-btn is-outline" onClick={() => open(blank, null)}>
            New automation
          </button>
        </div>
      </div>

      <div className="fm-auto">
        <nav className="fm-auto-list" aria-label="Automations">
          {recipes.map((p) => (
            <button key={p.slug} type="button" aria-pressed={picked === p.slug} onClick={() => open(p, p.slug)}>
              <strong>{p.name}</strong>
              <span>{describeTrigger(p)}</span>
            </button>
          ))}
        </nav>

        <section ref={detail} className="fm-auto-detail" aria-label="Selected automation">
          <div className="fm-segmented" role="group" aria-label="Trigger">
            {TIMINGS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={r.timing === id} onClick={() => setTiming(id)}>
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
                      list={key === 'object' ? 'fm-objects' : ['field', 'recipient', 'dateField'].includes(key) ? 'fm-paths' : undefined}
                      value={r[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                    />
                  </label>
                ))
              )}
              <button type="submit" className="fm-btn">
                Done
              </button>
              <datalist id="fm-objects">
                {objects.map((o) => (
                  <option key={o.apiName} value={o.apiName}>
                    {o.label}
                  </option>
                ))}
              </datalist>
              <datalist id="fm-paths">
                {paths.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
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
                    placeholder="Verified sender, like orders@example.org"
                    value={sender}
                    onChange={(e) => {
                      setSender(e.target.value);
                      setXml('');
                      setStatus('');
                    }}
                  />
                </label>
                <div>
                  <span aria-hidden="true">Subject</span>
                  <TokenField
                    className="fm-bare is-strong"
                    label="Subject"
                    placeholder="Add a subject"
                    value={r.subject}
                    onChange={(subject) => patch({ subject })}
                  />
                </div>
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
              </div>
            </FieldProvider>
          </div>

          <div className="fm-auto-foot">
            <p>Nothing sends until you activate the Flow in Salesforce.</p>
            <button type="button" className="fm-btn" onClick={download}>
              Download draft Flow
            </button>
            <button type="button" className="fm-btn fm-primary" onClick={design}>
              Design the email
            </button>
          </div>
          <p className="fm-auto-status" role="status">
            {status}
          </p>

          {xml && (
            <div className="fm-next">
              <h2>Next, in Salesforce</h2>
              <ol>
                <li>
                  Design the email here, then save and sync it. The Flow finds it by the ID <code>{r.slug}</code>.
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
            open({ ...blank, subject, body }, null);
            setStatus('Review the AI draft and confirm every detail before use.');
          }}
        />
      )}
    </main>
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
