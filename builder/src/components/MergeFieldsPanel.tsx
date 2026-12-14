import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Database, Search, Sparkles, X } from 'lucide-react';
import type { MergeFieldOption, RecordSearchOption } from '../types/template';

interface MergeFieldsPanelProps {
  targetObject: string;
  fields: MergeFieldOption[];
  loading: boolean;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  previewRecordLabel: string | null;
  onSearchRecords: (searchTerm: string) => Promise<RecordSearchOption[]>;
  onApplyRecordPreview: (record: RecordSearchOption) => Promise<void>;
  onClearRecordPreview: () => void;
  onSampleValueChange: (variable: string, value: string) => void;
  onInsertToken: (token: string) => void;
}

export const MergeFieldsPanel: React.FC<MergeFieldsPanelProps> = ({
  targetObject,
  fields,
  loading,
  detectedVariables,
  sampleValues,
  previewRecordLabel,
  onSearchRecords,
  onApplyRecordPreview,
  onClearRecordPreview,
  onSampleValueChange,
  onInsertToken,
}) => {
  const [search, setSearch] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [recordQuery, setRecordQuery] = useState('');
  const [records, setRecords] = useState<RecordSearchOption[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);

  useEffect(() => {
    if (!targetObject) {
      setRecords([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setRecordsLoading(true);
      onSearchRecords(recordQuery)
        .then((list) => {
          if (active) setRecords(list);
        })
        .catch(() => {
          if (active) setRecords([]);
        })
        .finally(() => {
          if (active) setRecordsLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [targetObject, recordQuery, onSearchRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.apiName.toLowerCase().includes(q) ||
        f.mergeToken.toLowerCase().includes(q)
    );
  }, [fields, search]);

  const directFields = filtered.filter((f) => f.group === 'Direct');
  const relatedFields = filtered.filter((f) => f.group === 'Related');

  const handleFieldClick = (token: string) => {
    onInsertToken(token);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(token).catch(() => {});
    }
    setCopiedToken(token);
    window.setTimeout(() => setCopiedToken((curr) => (curr === token ? null : curr)), 1400);
  };

  return (
    <div className="fm-merge-panel">
      {targetObject && (
        <div className="fm-record-preview-card">
          <div className="fm-group-title">
            <Database size={12} /> Preview with Live {targetObject}
          </div>
          {previewRecordLabel ? (
            <div className="fm-active-record-pill">
              <span>
                Using <strong>{previewRecordLabel}</strong>
              </span>
              <button
                type="button"
                className="fm-btn fm-btn-ghost fm-btn-icon"
                onClick={onClearRecordPreview}
                title="Clear live record preview"
                aria-label="Clear live record preview"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <>
              <div className="fm-search-box fm-search-sm">
                <Search size={13} />
                <input
                  type="text"
                  placeholder={`Search ${targetObject} records...`}
                  value={recordQuery}
                  onChange={(e) => setRecordQuery(e.target.value)}
                />
              </div>
              {recordsLoading ? (
                <div className="fm-muted-note">Searching org records...</div>
              ) : records.length === 0 ? (
                <div className="fm-muted-note">No recent {targetObject} records found.</div>
              ) : (
                <div className="fm-record-list">
                  {records.slice(0, 5).map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      className="fm-record-row"
                      data-record-id={rec.id}
                      onClick={() => void onApplyRecordPreview(rec)}
                    >
                      <span className="fm-field-label">{rec.label}</span>
                      {rec.subtitle && <span className="fm-record-sub">{rec.subtitle}</span>}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div className="fm-merge-section">
        <div className="fm-group-title">
          Salesforce Fields ({targetObject || 'None selected'})
        </div>
        <div className="fm-search-box">
          <Search size={14} />
          <input
            type="text"
            placeholder={`Filter ${targetObject || 'object'} fields...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {loading ? (
          <div className="fm-muted-note">Loading schema fields...</div>
        ) : fields.length === 0 ? (
          <div className="fm-muted-note">
            Choose a Salesforce Target Object in the top bar to browse its merge fields.
          </div>
        ) : (
          <div className="fm-field-groups">
            {directFields.length > 0 && (
              <div>
                <div className="fm-subgroup-title">Direct Fields</div>
                {directFields.map((f) => (
                  <button
                    key={f.mergeToken}
                    type="button"
                    className="fm-field-row"
                    onClick={() => handleFieldClick(f.mergeToken)}
                    title="Click to insert into active field (or copy)"
                  >
                    <div className="fm-field-row-main">
                      <span className="fm-field-label">{f.label}</span>
                      <code className="fm-field-token">{f.mergeToken}</code>
                    </div>
                    <span className="fm-field-action">
                      {copiedToken === f.mergeToken ? <Check size={13} /> : <Copy size={13} />}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {relatedFields.length > 0 && (
              <div>
                <div className="fm-subgroup-title">Parent Lookup Fields</div>
                {relatedFields.map((f) => (
                  <button
                    key={f.mergeToken}
                    type="button"
                    className="fm-field-row"
                    onClick={() => handleFieldClick(f.mergeToken)}
                    title="Click to insert into active field (or copy)"
                  >
                    <div className="fm-field-row-main">
                      <span className="fm-field-label">{f.label}</span>
                      <code className="fm-field-token">{f.mergeToken}</code>
                    </div>
                    <span className="fm-field-action">
                      {copiedToken === f.mergeToken ? <Check size={13} /> : <Copy size={13} />}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="fm-merge-section fm-merge-samples">
        <div className="fm-group-title">
          <Sparkles size={12} /> Detected Variables ({detectedVariables.length})
        </div>
        {detectedVariables.length === 0 ? (
          <div className="fm-muted-note">
            No <code>{'{{variables}}'}</code> detected yet.
          </div>
        ) : (
          <div className="fm-sample-list">
            {detectedVariables.map((v) => (
              <label key={v} className="fm-sample-item">
                <code>{`{{${v}}}`}</code>
                <input
                  type="text"
                  placeholder="Sample preview value..."
                  value={sampleValues[v] ?? ''}
                  onChange={(e) => onSampleValueChange(v, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
