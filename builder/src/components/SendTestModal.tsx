import { useEffect, useId, useState } from 'react';
import { fieldLabel } from '../data/fieldLabels';
import { canSimulate } from '../state/onboarding';
import type { ConnectionInfo, SendTestEmailResult } from '../types/template';
import { Dialog } from './ui';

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
  const formId = useId();
  const missing = detectedVariables.filter((v) => !sampleValues[v]).length;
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
  const accepted = result?.accepted;
  const title = accepted
    ? local
      ? 'Preview ready'
      : simulation
        ? 'Simulation accepted'
        : 'Email accepted'
    : local
      ? 'Preview this email'
      : simulation
        ? 'Send a test'
        : 'Send a real email';
  return (
    <Dialog
      title={title}
      busy={busy}
      onClose={onClose}
      footer={
        accepted ? (
          <button type="button" className="fm-btn fm-primary" onClick={onClose}>
            Continue editing
          </button>
        ) : (
          <>
            <button type="button" className="fm-btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              className="fm-btn fm-primary"
              type="submit"
              form={formId}
              disabled={busy || (!local && !simulation && !confirmed)}
            >
              {busy ? 'Sending…' : local ? 'Check preview' : simulation ? 'Run simulation' : 'Send live email'}
            </button>
          </>
        )
      }
    >
      <form id={formId} className="fm-form" onSubmit={(e) => void submit(e)}>
        {accepted ? (
          <div role="status">
            <p>
              {local
                ? 'Rendered here. Nothing was sent to FairMailer.'
                : simulation
                  ? 'This was a simulation. Nothing will reach an inbox.'
                  : 'Queued for delivery. Check the delivery log for the final status.'}
            </p>
            {result.emailId && (
              <p>
                Email ID <code>{result.emailId}</code>
              </p>
            )}
          </div>
        ) : (
          <>
            <p>
              {local
                ? 'Nothing will be sent.'
                : simulation
                  ? 'FairMailer simulates delivery with your test key. Use the workspace owner’s email. Nothing reaches an inbox.'
                  : 'Your live key delivers this email and uses your quota.'}
            </p>
            {local && !standalone && (
              <p>
                {!domain && c?.domainsChecked ? (
                  <a href="https://fairmailer.com/dashboard/domains" target="_blank" rel="noreferrer">
                    Verify a sender domain in FairMailer
                  </a>
                ) : (
                  'Sending is off until your key type, access and sender domain are verified.'
                )}
              </p>
            )}
            {!local && (
              <div className="fm-pair">
                <label className="fm-field">
                  <span>From</span>
                  <input type="email" required value={from} disabled={busy} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className="fm-field">
                  <span>To</span>
                  <input type="email" required value={to} disabled={busy} onChange={(e) => setTo(e.target.value)} />
                </label>
              </div>
            )}
          </>
        )}
        <div className="fm-mail">
          <strong>{subject || 'No subject'}</strong>
          <iframe
            title="Rendered email preview"
            sandbox=""
            srcDoc={
              '<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;;img-src data:">' +
              html
            }
          />
        </div>
        {!accepted && detectedVariables.length > 0 && (
          <details>
            <summary>
              {missing
                ? `${missing} ${missing === 1 ? 'value' : 'values'} missing`
                : `Edit values (${detectedVariables.length})`}
            </summary>
            <div className="fm-details">
              {detectedVariables.map((v) => (
                <label key={v} className="fm-field">
                  <span title={v}>{fieldLabel(v)}</span>
                  <input
                    type="text"
                    disabled={busy}
                    value={sampleValues[v] || ''}
                    onChange={(e) => {
                      setConfirmed(false);
                      onSampleValueChange(v, e.target.value);
                    }}
                  />
                </label>
              ))}
            </div>
          </details>
        )}
        {result && !accepted && (
          <p role="alert" className="is-warning">
            {errors[result.errorCode || ''] ||
              'Could not confirm the result. Check the FairMailer log before you try again.'}
          </p>
        )}
        {!local && live && !accepted && (
          <label className="fm-check">
            <input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} />
            Send a real email to {to || 'this address'}
          </label>
        )}
      </form>
    </Dialog>
  );
}
