import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import {
  FAIRMAILER_MAX_BODY_BYTES,
  applySampleValues,
  compileEmailHtml,
  utf8ByteLength,
} from '../compiler/compileEmail';
import { darken } from '../data/darkMode';
import { fieldLabel } from '../data/fieldLabels';
import { SCENES, dropTokens, sceneValues, type Scene } from '../state/review';
import type { EmailDocument, RecordSearchOption } from '../types/template';
import { useFields } from './TokenField';
import { CopyButton, usePopover } from './ui';

export function CodePane({
  html,
  autoText,
  customText,
  onCustomTextChange,
}: {
  /** With merge fields intact, as it is saved. */
  html: string;
  autoText: string;
  customText: string | undefined;
  onCustomTextChange: (value: string | undefined) => void;
}) {
  const [kind, setKind] = useState<'HTML' | 'Plain text'>('HTML');
  const bytes = utf8ByteLength(html);
  const over = bytes > FAIRMAILER_MAX_BODY_BYTES;
  const text = customText ?? autoText;
  return (
    <div className="fm-code-view">
      <div className="fm-code-head">
        <div className="fm-segmented" role="group" aria-label="Format">
          {(['HTML', 'Plain text'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
        {kind === 'HTML' ? (
          <span className={over ? 'is-over' : ''}>
            {(bytes / 1024).toFixed(1)} KB of {FAIRMAILER_MAX_BODY_BYTES / 1024} KB
            {over && '. Shorten this email before publishing.'}
          </span>
        ) : (
          <label className="fm-check">
            <input
              type="checkbox"
              checked={customText !== undefined}
              onChange={(e) => onCustomTextChange(e.target.checked ? autoText : undefined)}
            />
            Write my own version
          </label>
        )}
        <CopyButton key={kind} value={kind === 'HTML' ? html : text} label={kind === 'HTML' ? 'Copy HTML' : 'Copy text'} />
      </div>
      {kind === 'HTML' ? (
        <pre tabIndex={0}>{html}</pre>
      ) : (
        <textarea
          aria-label="Plain text version"
          readOnly={customText === undefined}
          value={text}
          onChange={(e) => onCustomTextChange(e.target.value)}
        />
      )}
    </div>
  );
}

interface PreviewPaneProps {
  doc: EmailDocument;
  subject: string;
  preheader: string;
  sender: string;
  targetObject: string;
  recordLabel: string | null;
  variables: string[];
  values: Record<string, string>;
  onValueChange: (variable: string, value: string) => void;
  onSearchRecords: (term: string) => Promise<RecordSearchOption[]>;
  onPickRecord: (record: RecordSearchOption) => Promise<void>;
  onClearRecord: () => void;
  onOpenData: () => void;
}

export function PreviewPane({ doc, subject, preheader, sender, onOpenData, ...data }: PreviewPaneProps) {
  const { fields } = useFields();
  const [scene, setScene] = useState<Scene>('Sample data');
  const [dark, setDark] = useState(false);
  const { variables, values: samples } = data;
  const values = useMemo(() => sceneValues(scene, variables, samples, doc.fields), [scene, variables, samples, doc.fields]);
  const html = useMemo(() => {
    const filled = dropTokens(compileEmailHtml(doc, { preheader, sampleValues: values }));
    return dark ? darken(filled) : filled;
  }, [doc, preheader, values, dark]);
  const line = (text: string) => dropTokens(applySampleValues(text, values, false));
  const gaps = variables.filter((v) => !doc.fields?.[v]?.required && !doc.fields?.[v]?.fallback?.trim());
  const required = variables.filter((v) => doc.fields?.[v]?.required);
  return (
    <div className={`fm-preview ${dark ? 'is-dark' : ''}`}>
      <div className="fm-preview-bar">
        <div className="fm-segmented" role="group" aria-label="Preview with">
          {SCENES.map((s) => (
            <button key={s} type="button" aria-pressed={scene === s} onClick={() => setScene(s)}>
              {s}
            </button>
          ))}
        </div>
        {scene === 'Sample data' && <DataPicker {...data} />}
        {scene === 'Long values' && <p>Check that long names still fit.</p>}
        {scene === 'Missing values' && (
          <p>
            {!variables.length ? (
              'This email uses no Salesforce fields.'
            ) : gaps.length ? (
              <>
                Look for a gap at {gaps.map((v) => fieldLabel(v, fields)).join(', ')}.{' '}
                <button type="button" className="fm-link" onClick={onOpenData}>
                  Add a fallback
                </button>
              </>
            ) : required.length ? (
              `Without ${required.map((v) => fieldLabel(v, fields)).join(', ')}, the email is not sent.`
            ) : (
              'Your fallbacks fill every gap.'
            )}
          </p>
        )}
        <label className="fm-check">
          <input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} />
          Dark mode
        </label>
      </div>
      <div className="fm-devices">
        {(['Desktop', 'Phone'] as const).map((device) => (
          <section
            key={device}
            aria-label={device}
            className={`fm-device ${device === 'Phone' ? 'is-phone' : ''}`}
            style={device === 'Phone' ? undefined : { maxWidth: doc.theme.contentWidth + 80 }}
          >
            <div className="fm-device-head">
              <b>{line(subject) || 'No subject'}</b>
              <small>{sender}</small>
            </div>
            <iframe title={`${device} preview`} sandbox="" srcDoc={html} />
          </section>
        ))}
      </div>
    </div>
  );
}

function DataPicker({
  targetObject,
  recordLabel,
  variables,
  values,
  onValueChange,
  onSearchRecords,
  onPickRecord,
  onClearRecord,
}: Pick<
  PreviewPaneProps,
  | 'targetObject'
  | 'recordLabel'
  | 'variables'
  | 'values'
  | 'onValueChange'
  | 'onSearchRecords'
  | 'onPickRecord'
  | 'onClearRecord'
>) {
  const { fields } = useFields();
  const records = usePopover();
  const data = usePopover();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<RecordSearchOption[] | null>(null);
  const missing = useMemo(() => variables.filter((v) => !values[v]).length, [variables, values]);

  useEffect(() => {
    if (!records.open || !targetObject) return;
    let active = true;
    setFound(null);
    const timer = window.setTimeout(() => {
      onSearchRecords(query)
        .then((list) => active && setFound(list))
        .catch(() => active && setFound([]));
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [records.open, targetObject, query, onSearchRecords]);

  if (!variables.length) return <span>No Salesforce fields in this email</span>;
  return (
    <div className="fm-preview-data">
      <span>Showing</span>
      <div className="fm-menu" ref={records.wrap}>
        <button
          type="button"
          className="fm-btn is-value"
          aria-expanded={records.open}
          disabled={!targetObject}
          onClick={() => records.setOpen(!records.open)}
        >
          {recordLabel ? (/^\d/.test(recordLabel) ? `${targetObject} ${recordLabel}` : recordLabel) : 'Example values'}
          {targetObject && <ChevronDown size={16} />}
        </button>
        {records.open && (
          <div className="fm-popover">
            <label className="fm-search">
              <Search size={15} />
              <input
                autoFocus
                type="search"
                aria-label={`Search ${targetObject} records`}
                placeholder={`Search ${targetObject} records`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="fm-popover-list">
              {recordLabel && (
                <button
                  type="button"
                  className="fm-row-btn"
                  onClick={() => {
                    onClearRecord();
                    records.setOpen(false);
                  }}
                >
                  <span>Example values</span>
                </button>
              )}
              {found?.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="fm-row-btn"
                  onClick={() => {
                    records.setOpen(false);
                    void onPickRecord(r);
                  }}
                >
                  <span>{r.label}</span>
                  {r.subtitle && <small>{r.subtitle}</small>}
                </button>
              ))}
              {!found && <p className="fm-note">Searching…</p>}
              {found?.length === 0 && <p className="fm-note">No {targetObject} records found.</p>}
            </div>
          </div>
        )}
      </div>
      <div className="fm-menu" ref={data.wrap}>
        <button
          type="button"
          className={`fm-link ${missing ? 'is-warning' : ''}`}
          aria-expanded={data.open}
          onClick={() => data.setOpen(!data.open)}
        >
          {missing ? `${missing} ${missing === 1 ? 'value' : 'values'} missing` : 'Edit values'}
        </button>
        {data.open && (
          <div className="fm-popover is-values">
            {variables.map((v) => (
              <label key={v} className="fm-field">
                <span title={v}>{fieldLabel(v, fields)}</span>
                <input
                  type="text"
                  placeholder="No value"
                  value={values[v] ?? ''}
                  onChange={(e) => onValueChange(v, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
