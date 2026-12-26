import { useEffect, useId, useState } from 'react';
import { fieldLabel } from '../data/fieldLabels';
import { canSimulate } from '../state/onboarding';
import type { ConnectionInfo, SendTestEmailResult } from '../types/template';
import { Dialog } from './ui';

type Mode = 'local' | 'onboarding' | 'test' | 'live';

interface Props {
  defaultToEmail: string;
  defaultSender?: string;
  subject: string;
  html: string;
  standalone: boolean;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  connection: ConnectionInfo | null;
  onSampleValueChange: (variable: string, value: string) => void;
  onSend: (
    fromEmail: string,
    toEmail: string,
    mode: 'test' | 'live' | 'onboarding',
    tracking: boolean,
  ) => Promise<SendTestEmailResult>;
  onOpenSetup: () => void;
  onClose: () => void;
}

// Pictures load as they do in an inbox. It goes inside <head>, so the page keeps its doctype and phone layout.
const PREVIEW_POLICY =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: data:">';
const ONBOARDING = 'onboarding@fairmailer.com';
const errors: Record<string, string> = {
  recipient_not_allowed: 'Use the FairMailer workspace owner’s address for a simulation.',
  domain_not_verified: 'Verify your sender domain in FairMailer before testing.',
  forbidden: 'Check key access and the allowed sender domain, then verify again.',
  invalid_api_key: 'Replace the key in Salesforce and verify again.',
  invalid_request: 'Check the sender, recipient and subject before trying again.',
};
const TITLES: Record<Mode, string> = {
  local: 'Preview this email',
  onboarding: 'Send to my inbox',
  test: 'Send a test',
  live: 'Send a real email',
};
const DONE: Record<Mode, string> = {
  local: 'Preview ready',
  onboarding: 'Preview sent',
  test: 'Simulation accepted',
  live: 'Email accepted',
};
const ACTIONS: Record<Mode, string> = {
  local: 'Check preview',
  onboarding: 'Send to my inbox',
  test: 'Run simulation',
  live: 'Send live email',
};

export function SendTestModal({
  defaultToEmail,
  defaultSender,
  subject,
  html,
  standalone,
  detectedVariables,
  sampleValues,
  connection: c,
  onSampleValueChange,
  onSend,
  onOpenSetup,
  onClose,
}: Props) {
  const formId = useId();
  const missing = detectedVariables.filter((v) => !sampleValues[v]).length;
  const domain = c?.domains.find((d) => d.status === 'verified')?.domain;
  const [from, setFrom] = useState(defaultSender?.trim() || (domain ? 'noreply@' + domain : ''));
  const [to, setTo] = useState(defaultToEmail);
  const [tracking, setTracking] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendTestEmailResult | null>(null);

  const simulation = canSimulate(c);
  const live = Boolean(c?.connected && c.keyKind === 'live' && c.keyScope === 'manage');
  const ownDomain = Boolean(!standalone && domain && (simulation || live));
  const inbox = Boolean(!standalone && c?.connected && defaultToEmail);
  const [toInbox, setToInbox] = useState(false);
  const mode: Mode =
    inbox && (toInbox || !ownDomain) ? 'onboarding' : ownDomain ? (simulation ? 'test' : 'live') : 'local';
  const needsConfirm = mode === 'live' || mode === 'onboarding';

  useEffect(() => {
    setConfirmed(false);
  }, [from, to, c, mode, tracking]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || (needsConfirm && !confirmed)) return;
    if (mode === 'local') {
      setResult({ accepted: true });
      return;
    }
    setBusy(true);
    try {
      setResult(
        mode === 'onboarding'
          ? await onSend(ONBOARDING, defaultToEmail, mode, false)
          : await onSend(from.trim(), to.trim(), mode, tracking && mode === 'live'),
      );
    } catch {
      setResult({ accepted: false });
    } finally {
      setBusy(false);
    }
  };

  const accepted = result?.accepted;
  return (
    <Dialog
      title={accepted ? DONE[mode] : TITLES[mode]}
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
            <button className="fm-btn fm-primary" type="submit" form={formId} disabled={busy || (needsConfirm && !confirmed)}>
              {busy ? 'Sending…' : ACTIONS[mode]}
            </button>
          </>
        )
      }
    >
      <form id={formId} className="fm-form" onSubmit={(e) => void submit(e)}>
        {accepted ? (
          <div role="status">
            <p>
              {mode === 'local'
                ? 'Rendered here. Nothing was sent to FairMailer.'
                : mode === 'test'
                  ? 'This was a simulation. Nothing will reach an inbox.'
                  : mode === 'onboarding'
                    ? `Sent from ${ONBOARDING} to ${defaultToEmail}. It should arrive shortly.`
                    : 'Queued for delivery. Check the delivery log for the final status.'}
            </p>
            {result.emailId && (
              <p>
                Email ID <code>{result.emailId}</code>
              </p>
            )}
            {result.logUnavailable && (
              <p role="alert" className="is-warning">
                Accepted, but tracking could not be saved. Do not resend.
              </p>
            )}
          </div>
        ) : (
          <>
            {ownDomain && inbox && (
              <div className="fm-segmented is-fill" role="group" aria-label="How to send">
                <button type="button" aria-pressed={!toInbox} onClick={() => setToInbox(false)}>
                  {simulation ? 'Simulate' : 'Send from my domain'}
                </button>
                <button type="button" aria-pressed={toInbox} onClick={() => setToInbox(true)}>
                  Send to my inbox
                </button>
              </div>
            )}
            <p>
              {mode === 'local'
                ? 'Nothing will be sent.'
                : mode === 'test'
                  ? 'FairMailer simulates delivery with your test key. Use the workspace owner’s email. Nothing reaches an inbox.'
                  : mode === 'live'
                    ? 'Your live key delivers this email and uses your quota.'
                    : 'Get a real copy in your Salesforce inbox. You do not need your own sender domain.'}
            </p>
            {mode === 'onboarding' && (
              <dl className="fm-facts">
                <div>
                  <dt>From</dt>
                  <dd>{ONBOARDING}</dd>
                </div>
                <div>
                  <dt>To</dt>
                  <dd>{defaultToEmail}</dd>
                </div>
              </dl>
            )}
            {!standalone && !c?.connected && (
              <p>
                To send it,{' '}
                <button type="button" className="fm-link" onClick={onOpenSetup}>
                  connect FairMailer
                </button>
                .
              </p>
            )}
            {!standalone && c?.connected && !domain && c.domainsChecked && (
              <p>
                To send from your own address,{' '}
                <a href="https://fairmailer.com/dashboard/domains" target="_blank" rel="noreferrer">
                  verify a sender domain
                </a>
                .
              </p>
            )}
            {(mode === 'test' || mode === 'live') && (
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
            srcDoc={html.replace('<head>', '<head>' + PREVIEW_POLICY)}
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
        {mode === 'live' && !accepted && (
          <label className="fm-check">
            <input type="checkbox" checked={tracking} disabled={busy} onChange={(e) => setTracking(e.target.checked)} />
            <span>
              Track opens and up to 50 HTTPS links for 90 days
              <small>Only with the recipient’s permission.</small>
            </span>
          </label>
        )}
        {needsConfirm && !accepted && (
          <label className="fm-check">
            <input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} />
            {mode === 'live' ? `Send a real email to ${to || 'this address'}` : `Send this preview to ${defaultToEmail}`}
          </label>
        )}
      </form>
    </Dialog>
  );
}
