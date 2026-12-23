import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { FAIRMAILER_MAX_BODY_BYTES, utf8ByteLength } from '../compiler/compileEmail';
import { fieldLabel } from '../data/fieldLabels';
import type { RecordSearchOption } from '../types/template';
import type { StudioViewMode } from './StudioTopBar';
import { useFields } from './TokenField';
import { CopyButton, usePopover } from './ui';

interface PreviewPaneProps {
  mode: Exclude<StudioViewMode, 'edit'>;
  onModeChange: (mode: StudioViewMode) => void;
  subject: string;
  /** With values filled in, for looking at. */
  previewHtml: string;
  /** With merge fields intact, as it is saved. */
  html: string;
  backdropColor: string;
  contentWidth: number;
  targetObject: string;
  recordLabel: string | null;
  variables: string[];
  values: Record<string, string>;
  onValueChange: (variable: string, value: string) => void;
  onSearchRecords: (term: string) => Promise<RecordSearchOption[]>;
  onPickRecord: (record: RecordSearchOption) => Promise<void>;
  onClearRecord: () => void;
  autoText: string;
  customText: string | null;
  onCustomTextChange: (value: string | null) => void;
}

export function PreviewPane(props: PreviewPaneProps) {
  const { mode, html, autoText, customText, onCustomTextChange } = props;
  if (mode === 'desktop' || mode === 'mobile') return <Preview {...props} phone={mode === 'mobile'} />;

  if (mode === 'html') {
    const bytes = utf8ByteLength(html);
    const over = bytes > FAIRMAILER_MAX_BODY_BYTES;
    return (
      <div className="fm-code-view">
        <div className="fm-code-head">
          <h2>HTML</h2>
          <span className={over ? 'is-over' : ''}>
            {(bytes / 1024).toFixed(1)} KB of {FAIRMAILER_MAX_BODY_BYTES / 1024} KB
            {over && '. Shorten this email before syncing.'}
          </span>
          <CopyButton value={html} label="Copy HTML" />
        </div>
        <pre tabIndex={0}>{html}</pre>
      </div>
    );
  }

  const text = customText ?? autoText;
  return (
    <div className="fm-code-view">
      <div className="fm-code-head">
        <h2>Plain text</h2>
        <label className="fm-check">
          <input
            type="checkbox"
            checked={customText !== null}
            onChange={(e) => onCustomTextChange(e.target.checked ? autoText : null)}
          />
          Write my own version
        </label>
        <CopyButton value={text} label="Copy text" />
      </div>
      <textarea
        aria-label="Plain text version"
        readOnly={customText === null}
        value={text}
        onChange={(e) => onCustomTextChange(e.target.value)}
      />
    </div>
  );
}

function Preview({
  phone,
  onModeChange,
  subject,
  previewHtml,
  backdropColor,
  contentWidth,
  ...rest
}: PreviewPaneProps & { phone: boolean }) {
  return (
    <div className="fm-preview" style={{ backgroundColor: backdropColor }}>
      <div className="fm-preview-bar">
        <DataPicker {...rest} />
        <div className="fm-segmented" role="group" aria-label="Screen size">
          <button type="button" aria-pressed={!phone} onClick={() => onModeChange('desktop')}>
            Desktop
          </button>
          <button type="button" aria-pressed={phone} onClick={() => onModeChange('mobile')}>
            Phone
          </button>
        </div>
      </div>
      <div className={`fm-device ${phone ? 'is-phone' : ''}`} style={{ maxWidth: phone ? 375 : contentWidth + 80 }}>
        <p className="fm-device-subject">{subject || 'No subject'}</p>
        <iframe title={phone ? 'Phone preview' : 'Desktop preview'} sandbox="" srcDoc={previewHtml} />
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
