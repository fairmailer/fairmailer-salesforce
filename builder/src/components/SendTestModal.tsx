import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { canSimulate } from '../state/onboarding';
import type { ConnectionInfo, SendTestEmailResult } from '../types/template';

interface Props {
  defaultToEmail: string;
  subject: string;
  html: string;
  standalone: boolean;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  connection: ConnectionInfo | null;
  onSampleValueChange: (variable: string, value: string) => void;
  onSend: (fromEmail: string, toEmail: string, mode: 'test' | 'live') => Promise<SendTestEmailResult>;
  onClose: () => void;
}

const errors: Record<string, string> = {
  recipient_not_allowed: 'Use the FairMailer workspace owner’s address for a simulation.',
  domain_not_verified: 'Verify your sender domain in FairMailer before testing.',
  forbidden: 'Check key access and the allowed sender domain, then verify again.',
  invalid_api_key: 'Replace the key in Salesforce and verify again.',
  invalid_request: 'Check the sender, recipient and subject before trying again.',
};

export function SendTestModal({
  defaultToEmail,
  subject,
  html,
  standalone,
  detectedVariables,
  sampleValues,
  connection: c,
  onSampleValueChange,
  onSend,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const domain = c?.domains.find((d) => d.status === 'verified')?.domain;
  const [from, setFrom] = useState(domain ? 'noreply@' + domain : '');
  const [to, setTo] = useState(defaultToEmail);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendTestEmailResult | null>(null);
  const simulation = canSimulate(c);
  const live = c?.connected && c.keyKind === 'live' && c.keyScope === 'manage';
  const local = standalone || !domain || (!simulation && !live);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    setConfirmed(false);
  }, [from, to, c]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || (!local && !simulation && !confirmed)) return;
    if (local) {
      setResult({ accepted: true });
      return;
    }
    setBusy(true);
    try {
      setResult(await onSend(from.trim(), to.trim(), simulation ? 'test' : 'live'));
    } catch {
      setResult({ accepted: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="fm-setup"
      onCancel={(e) => (busy ? e.preventDefault() : onClose())}
      aria-label="Test email"
    >
      <div className="fm-modal-header">
        <div>
          <div className="fm-eyebrow">{local ? 'Local preview' : simulation ? 'Test mode' : 'Live mode'}</div>
          <h2>
            {result?.accepted
              ? local
                ? 'Preview ready'
                : simulation
                  ? 'Simulation accepted'
                  : 'Email accepted'
              : 'Try your email'}
          </h2>
        </div>
        <button disabled={busy} className="fm-btn fm-btn-ghost" onClick={onClose} aria-label="Close test">
          <X size={18} />
        </button>
      </div>
      <form className="fm-modal-body" onSubmit={submit}>
        {result?.accepted ? (
          <div role="status" className="fm-alert is-success">
            <CheckCircle2 size={18} />
            <div>
              {local
                ? 'Rendered here. Nothing was sent to FairMailer.'
                : simulation
                  ? 'Simulation only. Nothing will reach an inbox.'
                  : 'Queued for delivery. Check the delivery log for the final status.'}
              {result.emailId && (
                <div>
                  Email ID <code>{result.emailId}</code>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <p>
              {local
                ? 'Local preview only. No email will be sent.'
                : simulation
                  ? 'FairMailer will simulate delivery. Use your workspace owner’s email. No inbox delivery.'
                  : 'This sends a real email through FairMailer and uses your quota.'}
            </p>
            {local && !standalone && (
              <p>
                {!domain && c?.domainsChecked ? (
                  <a href="https://fairmailer.com/dashboard/domains" target="_blank" rel="noreferrer">
                    Verify a sender domain in FairMailer
                  </a>
                ) : (
                  'Delivery is disabled until your key type, access and sender domain are verified.'
                )}
              </p>
            )}
            {!local && (
              <>
                <label className="fm-field">
                  From
                  <input
                    type="email"
                    required
                    value={from}
                    disabled={busy}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label className="fm-field">
                  To
                  <input
                    type="email"
                    required
                    value={to}
                    disabled={busy}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
              </>
            )}
          </>
        )}
        <strong>{subject}</strong>
        <iframe
          title="Rendered email preview"
          sandbox=""
          style={{ width: '100%', height: 220, border: '1px solid #dae2ed', borderRadius: 8 }}
          srcDoc={
            '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;;img-src data:">' +
            html
          }
        />
        {!result?.accepted && detectedVariables.length > 0 && (
          <details>
            <summary>Sample values ({detectedVariables.length})</summary>
            {detectedVariables.map((v) => (
              <label key={v} className="fm-field">
                {v}
                <input
                  disabled={busy}
                  value={sampleValues[v] || ''}
                  onChange={(e) => {
                    setConfirmed(false);
                    onSampleValueChange(v, e.target.value);
                  }}
                />
              </label>
            ))}
          </details>
        )}
        {result && !result.accepted && (
          <p role="alert">
            {errors[result.errorCode || ''] ||
              'Could not confirm the result. Check the FairMailer log before retrying.'}
          </p>
        )}
        {!local && live && !result?.accepted && (
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{' '}
            Send a real email to {to}.
          </label>
        )}
        <div className="fm-modal-footer">
          <button type="button" className="fm-btn fm-btn-secondary" disabled={busy} onClick={onClose}>
            {result?.accepted ? 'Continue editing' : 'Cancel'}
          </button>
          {!result?.accepted && (
            <button
              className="fm-btn fm-btn-primary"
              type="submit"
              disabled={busy || (!local && !simulation && !confirmed)}
            >
              {busy
                ? 'Submitting…'
                : local
                  ? 'Preview locally'
                  : simulation
                    ? 'Run simulation'
                    : 'Send live email'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
