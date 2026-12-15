import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Workflow, Palette, Sparkles, X } from 'lucide-react';
import { defaultBrand, flowXml, recipes, starter, type Recipe } from '../data/automations';
import { salesforceBridge, type Brand } from '../bridge/salesforceBridge';
import type { StarterPreset } from '../data/starters';

export function AutomationDesk({
  openEditor,
  slugs,
}: {
  openEditor: (p: StarterPreset) => void;
  slugs: string[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'recipe' | 'brand' | 'draft'>('recipe');
  const [kit, setKit] = useState(defaultBrand);
  const [brand, setBrand] = useState(defaultBrand);
  const [r, setR] = useState(recipes[0]);
  const [sender, setSender] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [brief, setBrief] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [xml, setXml] = useState('');
  useEffect(() => {
    let active = true;
    salesforceBridge
      .getBrand()
      .then((b) => {
        if (b && active) setKit(b);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  function show(view: typeof mode, recipe = recipes[0]) {
    setMode(view);
    setBrand(kit);
    setStatus('');
    setXml('');
    setR({ ...recipe });
    setBrief('');
    dialog.current?.showModal();
  }
  function patch(change: Partial<Recipe>) {
    setR({ ...r, ...change });
    setXml('');
    setStatus('');
  }
  function edit() {
    if (!r.subject.trim() || !r.body.trim() || !r.name.trim() || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(r.slug)) {
      setStatus('Check the title, lowercase slug, subject and message.');
      return;
    }
    if (slugs.includes(r.slug)) {
      setStatus('That slug is in use. Open the saved template or choose a unique slug for a new one.');
      return;
    }
    dialog.current?.close();
    openEditor(starter(r, kit));
  }
  async function save() {
    if (!brand.company.trim() || (brand.logo && !/^https:\/\/[^\s"<>]+$/i.test(brand.logo))) {
      setStatus('Enter a company and use an HTTPS logo URL.');
      return;
    }
    setBusy(true);
    try {
      await salesforceBridge.saveBrand(brand);
      setKit(brand);
      setStatus('Saved. New automation templates will use this kit.');
    } catch {
      setStatus('Could not save. Check your FairMailer Admin permissions.');
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    setBusy(true);
    setStatus('Drafting…');
    try {
      const draft = await salesforceBridge.draft(brief.trim());
      const [subject, ...body] = draft.trim().split(/\r?\n/);
      if (!body.join('').trim()) throw Error();
      patch({ subject: subject.replace(/^Subject:\s*/i, '').slice(0, 200), body: body.join('\n').trim() });
      setMode('recipe');
      setStatus('Review the AI draft and confirm every detail before use.');
    } catch {
      setStatus('AI unavailable. Ask an admin to configure FairMailer_AI or use a starter.');
    } finally {
      setBusy(false);
    }
  }
  function exportFlow() {
    try {
      const data = flowXml(r, sender.trim());
      setXml(data);
      setStatus('');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/xml' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FM_' + r.slug.replace(/-/g, '_') + '.flow-meta.xml';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setStatus((e as Error).message);
    }
  }
  const field = (
    label: string,
    k: 'object' | 'recipient' | 'name' | 'slug' | 'field' | 'value' | 'subject' | 'dateField',
  ) => (
    <label>
      {label}
      <input value={r[k]} onChange={(e) => patch({ [k]: e.target.value })} />
    </label>
  );
  const brandField = (label: string, k: keyof Brand, max: number) => (
    <label>
      {label}
      <input
        type={k === 'color' ? 'color' : 'text'}
        value={brand[k] || ''}
        maxLength={max}
        onChange={(e) => setBrand({ ...brand, [k]: e.target.value })}
      />
    </label>
  );
  const blank = { ...recipes[0], slug: 'custom-email', name: 'Custom email', subject: '', body: '' };
  return (
    <section className="fm-desk">
      <div className="fm-desk-heading">
        <h2>What would you like to automate?</h2>
        <button className="fm-btn fm-btn-secondary" onClick={() => show('brand')}>
          <Palette size={14} />
          Brand kit
        </button>
        <button className="fm-btn fm-btn-secondary" onClick={() => show('draft', blank)}>
          <Sparkles size={14} />
          Draft with AI
        </button>
        <button className="fm-btn fm-btn-secondary" onClick={() => show('recipe', blank)}>
          + Custom automation
        </button>
      </div>
      <div className="fm-picks">
        {recipes.slice(0, expanded ? recipes.length : 3).map((p) => (
          <button key={p.slug} onClick={() => show('recipe', p)}>
            <small>
              <Workflow size={14} />
              {p.object}
            </small>
            <strong>
              {p.name} <ArrowRight size={15} />
            </strong>
            {p.timing === 'scheduled'
              ? p.days + (p.days === 1 ? ' day before ' : ' days before ') + p.dateField
              : p.field
                ? p.field + ' changes to ' + p.value
                : 'When a record is created'}
          </button>
        ))}
      </div>
      <button className="fm-btn fm-btn-ghost" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show fewer' : 'See all 12 automations'}
      </button>
      <dialog
        ref={dialog}
        className="fm-setup fm-recipe"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="fm-modal-header">
          <h2>
            {mode === 'brand'
              ? 'Shared brand kit'
              : mode === 'draft'
                ? 'Draft with AI'
                : 'Prepare an automation'}
          </h2>
          <button
            className="fm-btn fm-btn-ghost"
            aria-label="Close"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            <X size={17} />
          </button>
        </div>
        <div className="fm-modal-body">
          {mode === 'brand' ? (
            <>
              <p>
                Applied to new automation templates. Existing designs stay unchanged. Use a public logo that
                email recipients can load.
              </p>
              {brandField('Company', 'company', 80)}
              {brandField('Accent', 'color', 7)}
              {brandField('Logo URL (optional)', 'logo', 255)}
              {brandField('Footer address', 'footer', 255)}
              <button className="fm-btn fm-btn-primary" disabled={busy} onClick={save}>
                Save brand kit
              </button>
            </>
          ) : mode === 'draft' ? (
            <>
              <p>
                Describe an email without names, customer details or secrets. Only this brief goes to OpenAI
                through your admin’s optional connection. Provider charges may apply.
              </p>
              <label>
                Brief
                <textarea
                  maxLength={800}
                  placeholder="A short, reassuring reply confirming a repair request"
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                />
              </label>
              <button className="fm-btn fm-btn-primary" onClick={generate} disabled={busy || !brief.trim()}>
                Send brief to OpenAI
              </button>
            </>
          ) : (
            <>
              <p>
                Use field API names from your org. Replace example custom fields ending in __c or __r. Only
                send to authorized recipients.
              </p>
              <div className="fm-grid2">
                {field('Template name', 'name')}
                {field('Template slug', 'slug')}
                {field('Object', 'object')}
                {field('Recipient field', 'recipient')}
              </div>
              <label>
                Trigger
                <select value={r.timing} onChange={(e) => patch({ timing: e.target.value })}>
                  <option value="create">Record created</option>
                  <option value="update">Updated to match a condition</option>
                  <option value="scheduled">Before a record date</option>
                </select>
              </label>
              {r.timing !== 'create' && (
                <div className="fm-grid2">
                  {field('Condition field', 'field')}
                  {field('Equals', 'value')}
                </div>
              )}
              {r.timing === 'scheduled' && (
                <div className="fm-grid2">
                  {field('Date field', 'dateField')}
                  <label>
                    Days before
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={r.days}
                      onChange={(e) => patch({ days: Number(e.target.value) })}
                    />
                  </label>
                </div>
              )}
              {field('Subject', 'subject')}
              <label>
                Message
                <textarea value={r.body} onChange={(e) => patch({ body: e.target.value })} />
              </label>
              <label>
                Verified sender for Flow export
                <input
                  type="email"
                  placeholder="orders@example.org"
                  value={sender}
                  onChange={(e) => {
                    setSender(e.target.value);
                    setXml('');
                  }}
                />
              </label>
              <p>
                Download the draft before opening Studio. It references the slug above, not the text. Save
                &amp; sync the template, deploy the XML under force-app/main/default/flows and debug in a
                sandbox before activation. Review opt-outs, fault handling and duplicate rules.
              </p>
              <div className="fm-steps-actions">
                <button className="fm-btn fm-btn-secondary" onClick={exportFlow}>
                  Download draft Flow
                </button>
                <button className="fm-btn fm-btn-primary" onClick={edit}>
                  Design template →
                </button>
              </div>
              {xml && (
                <label>
                  Draft XML · copy if download is blocked
                  <textarea readOnly onFocus={(e) => e.target.select()} value={xml} />
                </label>
              )}
            </>
          )}
          <p role="status">{status}</p>
        </div>
      </dialog>
    </section>
  );
}
