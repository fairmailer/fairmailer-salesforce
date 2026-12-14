import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Send, X } from 'lucide-react';
import type { ConnectionInfo, SendTestEmailResult } from '../types/template';

interface SendTestModalProps {
  open: boolean;
  defaultToEmail: string;
  subject: string;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  connection: ConnectionInfo | null;
  onSampleValueChange: (variable: string, value: string) => void;
  onSend: (fromEmail: string, toEmail: string) => Promise<SendTestEmailResult>;
  onClose: () => void;
}

export const SendTestModal: React.FC<SendTestModalProps> = ({
  open,
  defaultToEmail,
  subject,
  detectedVariables,
  sampleValues,
  connection,
  onSampleValueChange,
  onSend,
  onClose,
}) => {
  const verifiedDomains = useMemo(
    () => (connection?.domains || []).filter((d) => d.status === 'verified'),
    [connection]
  );
  const [fromEmail, setFromEmail] = useState(
    verifiedDomains[0] ? `noreply@${verifiedDomains[0].domain}` : 'onboarding@fairmailer.com'
  );
  const [toEmail, setToEmail] = useState(defaultToEmail || '');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendTestEmailResult | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResult(null);
    try {
      const res = await onSend(fromEmail.trim(), toEmail.trim());
      setResult(res);
    } catch (err) {
      setResult({
        accepted: false,
        errorCode: 'client_error',
        errorMessage: err instanceof Error ? err.message : 'Failed to send test email',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Send test email">
      <div className="fm-modal">
        <div className="fm-modal-header">
          <div>
            <h2>Send Test Email</h2>
            <p>Send a live or simulated preview through your FairMailer Named Credential.</p>
          </div>
          <button type="button" className="fm-btn fm-btn-ghost fm-btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="fm-modal-body" onSubmit={handleSubmit}>
          <label className="fm-field">
            <span>From address</span>
            <input
              type="email"
              required
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="orders@yourdomain.com"
            />
            <div className="fm-quick-chips">
              <button
                type="button"
                className="fm-chip-btn"
                onClick={() => setFromEmail('onboarding@fairmailer.com')}
              >
                onboarding@fairmailer.com
              </button>
              {verifiedDomains.slice(0, 3).map((d) => (
                <button
                  key={d.domain}
                  type="button"
                  className="fm-chip-btn"
                  onClick={() => setFromEmail(`noreply@${d.domain}`)}
                >
                  noreply@{d.domain}
                </button>
              ))}
            </div>
          </label>

          <label className="fm-field">
            <span>To address</span>
            <input
              type="email"
              required
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </label>

          <div className="fm-test-subject">
            <span>Subject:</span> <strong>{subject || '(empty)'}</strong>
          </div>

          {detectedVariables.length > 0 && (
            <div className="fm-test-vars">
              <div className="fm-group-title">Sample Variable Values</div>
              {detectedVariables.map((v) => (
                <label key={v} className="fm-sample-item">
                  <code>{`{{${v}}}`}</code>
                  <input
                    type="text"
                    placeholder={`Sample for ${v}`}
                    value={sampleValues[v] ?? ''}
                    onChange={(e) => onSampleValueChange(v, e.target.value)}
                  />
                </label>
              ))}
            </div>
          )}

          {result && (
            <div className={`fm-alert ${result.accepted ? 'is-success' : 'is-error'}`}>
              {result.accepted ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <div>
                {result.accepted ? (
                  <>
                    <strong>Accepted!</strong> Queued in FairMailer as{' '}
                    <code>{result.emailId}</code>.
                  </>
                ) : (
                  <>
                    <strong>{result.errorCode || 'Send failed'}:</strong>{' '}
                    {result.errorMessage || 'Check your External Credential and verified domain.'}
                  </>
                )}
              </div>
            </div>
          )}

          <div className="fm-modal-footer">
            <button type="button" className="fm-btn fm-btn-secondary" onClick={onClose}>
              Close
            </button>
            <button type="submit" className="fm-btn fm-btn-primary" disabled={sending}>
              <Send size={13} /> {sending ? 'Sending...' : 'Send Test Email'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
