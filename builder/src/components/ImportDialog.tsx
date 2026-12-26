import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { salesforceBridge, type Brand } from '../bridge/salesforceBridge';
import { convertTemplate, type ConvertedTemplate } from '../data/importTemplate';
import { count } from '../data/statusText';
import type { SalesforceTemplateOption, TemplateSource } from '../types/template';
import { Dialog } from './ui';

const MAX_PICKED = 20;
/** Salesforce stores up to 131,072 characters, and the design keeps a second copy of the HTML. */
const MAX_HTML = 100_000;

export function ImportDialog({
  from,
  brand,
  onImport,
  onClose,
}: {
  from: 'salesforce' | 'file';
  brand: Brand;
  onImport: (list: ConvertedTemplate[]) => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<SalesforceTemplateOption[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (from !== 'salesforce') return;
    let active = true;
    const timer = window.setTimeout(() => {
      salesforceBridge
        .searchSalesforceTemplates(term.trim())
        .then((list) => active && setFound(list))
        .catch((e) => active && setError(e instanceof Error ? e.message : 'Salesforce could not search. Try again.'));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [from, term]);

  const run = async (read: () => Promise<TemplateSource[]>) => {
    setBusy(true);
    setError('');
    try {
      const list = (await read()).map((source) => convertTemplate(source, brand));
      const usable = list.filter((t) => (t.html || t.text) && t.html.length <= MAX_HTML);
      if (!usable.length)
        setError(
          list.some((t) => t.html.length > MAX_HTML)
            ? 'This template is over 100,000 characters. Shorten it and try again.'
            : 'There is no email content to import here.',
        );
      else onImport(usable);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The template could not be read.');
    } finally {
      setBusy(false);
    }
  };

  if (from === 'file')
    return (
      <Dialog title="Import an HTML file" onClose={onClose} busy={busy}>
        <p>
          In Mailchimp, open the template menu, choose <b>Export as HTML</b>, then select that file here. HTML files from
          other email tools work too.
        </p>
        <p className="fm-note">Names, company details and dates become Salesforce fields where they match. Images stay at their current addresses.</p>
        <input
          ref={file}
          hidden
          type="file"
          accept=".html,.htm,text/html"
          aria-label="HTML file"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (chosen)
              void run(async () => [{ name: chosen.name.replace(/\.html?$/i, '').replace(/[_-]+/g, ' ').trim() || 'Imported email', html: await chosen.text() }]);
          }}
        />
        <div className="fm-actions">
          <button type="button" className="fm-btn fm-primary" disabled={busy} onClick={() => file.current?.click()}>
            {busy ? 'Reading…' : 'Choose a file'}
          </button>
        </div>
        {error && (
          <p role="alert" className="is-warning">
            {error}
          </p>
        )}
      </Dialog>
    );

  return (
    <Dialog
      title="Import Salesforce templates"
      onClose={onClose}
      busy={busy}
      footer={
        <button
          type="button"
          className="fm-btn fm-primary"
          disabled={busy || !picked.length}
          onClick={() => void run(() => salesforceBridge.readSalesforceTemplates(picked))}
        >
          {busy ? 'Importing…' : picked.length > 1 ? `Import ${count(picked.length, 'template')}` : 'Import template'}
        </button>
      }
    >
      <label className="fm-search">
        <Search size={18} />
        <input
          autoFocus
          type="search"
          aria-label="Search Salesforce templates"
          placeholder="Search by name"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <div className="fm-found fm-pick-list">
        {found?.map((t) => (
          <label key={t.id} className="fm-check">
            <input
              type="checkbox"
              checked={picked.includes(t.id)}
              disabled={!picked.includes(t.id) && picked.length >= MAX_PICKED}
              onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((id) => id !== t.id))}
            />
            <span>
              {t.name}
              <small>{[t.kind, t.subject].filter(Boolean).join(', ')}</small>
            </span>
          </label>
        ))}
        {!found && !error && <p role="status">Searching…</p>}
        {found?.length === 0 && <p role="status">No email templates found. Visualforce templates cannot be imported.</p>}
        {error && (
          <p role="alert" className="is-warning">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** Tells people what the conversion could not do, once, right after it. */
export function ImportNotes({ list, saved, onClose }: { list: ConvertedTemplate[]; saved: boolean; onClose: () => void }) {
  const flagged = list.filter((t) => t.notes.length);
  return (
    <Dialog
      title={saved ? `Imported ${count(list.length, 'template')} as drafts` : 'Check this template before you send it'}
      onClose={onClose}
      footer={
        <button type="button" className="fm-btn fm-primary" onClick={onClose}>
          {saved ? 'Done' : 'Continue editing'}
        </button>
      }
    >
      {!flagged.length && <p>Every field was matched. Preview each draft with a record, then sync it.</p>}
      {flagged.length > 0 && saved && (
        <p>
          {count(flagged.length, 'draft needs', 'drafts need')} a small change before you sync.
        </p>
      )}
      {flagged.map((t, i) => (
        <div key={i} className="fm-import-note">
          {saved && <strong>{t.name}</strong>}
          {t.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      ))}
    </Dialog>
  );
}
