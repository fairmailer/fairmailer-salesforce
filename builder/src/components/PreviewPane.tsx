import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { FAIRMAILER_MAX_BODY_BYTES, utf8ByteLength } from '../compiler/compileEmail';
import type { StudioViewMode } from './StudioTopBar';

interface PreviewPaneProps {
  mode: Exclude<StudioViewMode, 'edit'>;
  subject: string;
  html: string;
  autoText: string;
  customText: string | null;
  onCustomTextChange: (val: string | null) => void;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  mode,
  subject,
  html,
  autoText,
  customText,
  onCustomTextChange,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (content: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(content).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  if (mode === 'desktop' || mode === 'mobile') {
    const isMobile = mode === 'mobile';
    return (
      <div className="fm-preview-stage">
        <div className={`fm-preview-device ${isMobile ? 'is-mobile' : 'is-desktop'}`}>
          <div className="fm-preview-chrome">
            <span className="fm-dot" />
            <span className="fm-dot" />
            <span className="fm-dot" />
            <span className="fm-preview-subject">{subject || '(No subject)'}</span>
          </div>
          <iframe
            className="fm-preview-iframe"
            title={isMobile ? 'Mobile email preview' : 'Desktop email preview'}
            sandbox=""
            srcDoc={html}
          />
        </div>
      </div>
    );
  }

  if (mode === 'html') {
    const bytes = utf8ByteLength(html);
    const pct = Math.min(100, Math.round((bytes / FAIRMAILER_MAX_BODY_BYTES) * 100));
    const over = bytes > FAIRMAILER_MAX_BODY_BYTES;
    return (
      <div className="fm-code-stage">
        <div className="fm-code-header">
          <div className="fm-size-meter">
            <span>
              Compiled Email HTML: <strong>{(bytes / 1024).toFixed(1)} KB</strong> / 128 KB
            </span>
            <div className="fm-meter-track">
              <div
                className={`fm-meter-fill ${over ? 'is-over' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <button type="button" className="fm-btn fm-btn-secondary" onClick={() => handleCopy(html)}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy HTML'}
          </button>
        </div>
        <pre className="fm-code-block">{html}</pre>
      </div>
    );
  }

  const activeText = customText !== null ? customText : autoText;
  return (
    <div className="fm-code-stage">
      <div className="fm-code-header">
        <label className="fm-toggle-label">
          <input
            type="checkbox"
            checked={customText !== null}
            onChange={(e) => onCustomTextChange(e.target.checked ? autoText : null)}
          />
          <span>Customize plain text manually (otherwise auto-generated from blocks)</span>
        </label>
        <button type="button" className="fm-btn fm-btn-secondary" onClick={() => handleCopy(activeText)}>
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy Text'}
        </button>
      </div>
      <textarea
        className="fm-text-editor"
        readOnly={customText === null}
        value={activeText}
        onChange={(e) => onCustomTextChange(e.target.value)}
      />
    </div>
  );
};
