import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, Workflow, X } from 'lucide-react';

interface UseInFlowModalProps {
  open: boolean;
  slug: string;
  targetObject: string;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  lexOrigin?: string;
  onClose: () => void;
}

export const UseInFlowModal: React.FC<UseInFlowModalProps> = ({
  open,
  slug,
  targetObject,
  detectedVariables,
  sampleValues,
  lexOrigin,
  onClose,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { autoResolved, customVars, customJsonSnippet } = useMemo(() => {
    const prefix = targetObject ? `${targetObject.toLowerCase()}.` : '';
    const auto: string[] = [];
    const custom: string[] = [];
    for (const v of detectedVariables) {
      if (prefix && v.toLowerCase().startsWith(prefix)) {
        auto.push(v);
      } else {
        custom.push(v);
      }
    }
    const obj: Record<string, string> = {};
    for (const c of custom) {
      obj[c] = sampleValues[c] || `value_for_${c}`;
    }
    return {
      autoResolved: auto,
      customVars: custom,
      customJsonSnippet: custom.length > 0 ? JSON.stringify(obj, null, 2) : '',
    };
  }, [detectedVariables, targetObject, sampleValues]);

  if (!open) return null;

  const copy = (key: string, val: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1400);
  };

  const idempotencyFormula = `{!$Record.Id} & "-${slug}"`;
  const flowsUrl = lexOrigin ? `${lexOrigin}/lightning/setup/Flows/home` : '';

  return (
    <div className="fm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Use template in Salesforce Flow">
      <div className="fm-modal fm-modal-wide">
        <div className="fm-modal-header">
          <div>
            <h2>
              <Workflow size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Use &ldquo;{slug}&rdquo; in Salesforce Flow
            </h2>
            <p>
              Add the <strong>Send Transactional Email</strong> action on an <strong>Asynchronous Path</strong> in a Record-Triggered Flow (or any Screen/Autolaunched Flow).
            </p>
          </div>
          <button type="button" className="fm-btn fm-btn-ghost fm-btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="fm-modal-body">
          <div className="fm-flow-inputs">
            <div className="fm-flow-row">
              <div>
                <div className="fm-flow-label">Template ID (Slug)</div>
                <code>{slug}</code>
              </div>
              <button type="button" className="fm-btn fm-btn-secondary fm-btn-sm" onClick={() => copy('slug', slug)}>
                {copiedKey === 'slug' ? <Check size={12} /> : <Copy size={12} />}{' '}
                {copiedKey === 'slug' ? 'Copied' : 'Copy'}
              </button>
            </div>

            {targetObject && (
              <div className="fm-flow-row">
                <div>
                  <div className="fm-flow-label">Record ID (auto-resolves {targetObject} fields)</div>
                  <code>{'{!$Record.Id}'}</code>
                </div>
                <button
                  type="button"
                  className="fm-btn fm-btn-secondary fm-btn-sm"
                  onClick={() => copy('recordId', '{!$Record.Id}')}
                >
                  {copiedKey === 'recordId' ? <Check size={12} /> : <Copy size={12} />}{' '}
                  {copiedKey === 'recordId' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            <div className="fm-flow-row">
              <div>
                <div className="fm-flow-label">Idempotency key (Flow Formula)</div>
                <code>{idempotencyFormula}</code>
              </div>
              <button
                type="button"
                className="fm-btn fm-btn-secondary fm-btn-sm"
                onClick={() => copy('idem', idempotencyFormula)}
              >
                {copiedKey === 'idem' ? <Check size={12} /> : <Copy size={12} />}{' '}
                {copiedKey === 'idem' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {autoResolved.length > 0 && (
            <div className="fm-flow-section">
              <div className="fm-group-title">
                <CheckCircle2 size={12} /> Auto-resolved from Salesforce {'{!$Record}'} ({autoResolved.length})
              </div>
              <div className="fm-quick-chips">
                {autoResolved.map((v) => (
                  <span key={v} className="fm-sync-badge is-synced">
                    {`{{${v}}}`}
                  </span>
                ))}
              </div>
            </div>
          )}

          {customVars.length > 0 && (
            <div className="fm-flow-section">
              <div className="fm-field-head">
                <div className="fm-group-title">Custom Variables → Template Variables (JSON)</div>
                <button
                  type="button"
                  className="fm-btn fm-btn-secondary fm-btn-sm"
                  onClick={() => copy('vars', customJsonSnippet)}
                >
                  {copiedKey === 'vars' ? <Check size={12} /> : <Copy size={12} />}{' '}
                  {copiedKey === 'vars' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
              <pre className="fm-code-block" style={{ maxHeight: 150 }}>{customJsonSnippet}</pre>
            </div>
          )}

          <div className="fm-modal-footer">
            {flowsUrl && (
              <a
                className="fm-btn fm-btn-secondary"
                href={flowsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Flow Builder <ExternalLink size={13} />
              </a>
            )}
            <button type="button" className="fm-btn fm-btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
