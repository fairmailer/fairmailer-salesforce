import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, LockKeyhole, X } from 'lucide-react';
import { guidance, preferences } from '../state/onboarding';
import type { ConnectionInfo } from '../types/template';
import { ConnectionChecks } from './Welcome';

interface Props {
  lexOrigin?: string;
  user: string;
  connection: ConnectionInfo | null;
  checking: boolean;
  onRefreshConnection: () => Promise<void>;
  onClose: () => void;
  onTry: () => void;
}

export function SetupGuideModal({
  lexOrigin,
  user,
  connection: c,
  checking,
  onRefreshConnection,
  onClose,
  onTry,
}: Props) {
  const prefs = preferences(user);
  const [step, setStep] = useState(c?.connected ? 3 : prefs.read('step') === '2' ? 2 : 1);
  const [copy, setCopy] = useState('Copy');
  const dialog = useRef<HTMLDialogElement>(null);
  const ready = c?.connected && !c.needsManageScope;
  const next = (n: number) => {
    prefs.write('step', String(n));
    setStep(n);
  };
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (ready) setStep(3);
  }, [ready]);
  const link = (url: string, label: string) => (
    <a className="fm-btn fm-btn-secondary" href={url} target="_blank" rel="noopener noreferrer">
      {label} <ExternalLink size={13} />
    </a>
  );
  const verify = () => {
    setStep(3);
    void onRefreshConnection();
  };
  return (
    <dialog ref={dialog} className="fm-setup" aria-labelledby="setup-title" onCancel={onClose}>
      <div className="fm-modal-header">
        <div>
          <div className="fm-eyebrow">FairMailer · Step {step} of 3</div>
          <h2 id="setup-title">
            {step === 1
              ? 'Get your FairMailer key'
              : step === 2
                ? 'Save the key in Salesforce'
                : checking
                  ? 'Checking your connection…'
                  : ready
                    ? 'FairMailer is connected'
                    : 'Check your setup'}
          </h2>
        </div>
        <button className="fm-btn fm-btn-ghost" aria-label="Close setup" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="fm-progress">
        {['API key', 'Salesforce', 'Verify'].map((label, i) => (
          <span
            key={label}
            aria-current={i + 1 === step ? 'step' : undefined}
            className={i < step ? 'active' : ''}
          >
            {label}
          </span>
        ))}
      </div>
      <div className="fm-modal-body" key={step}>
        {step === 1 && (
          <>
            <p>
              Open FairMailer, review these settings and choose <b>Create key</b>. Copy the key for the next
              step.
            </p>
            <div className="fm-checks">
              <div>
                Name <strong>Salesforce</strong>
              </div>
              <div>
                Type <strong>Test</strong>
              </div>
              <div>
                Access <strong>Manage</strong>
              </div>
            </div>
            <p>
              Manage lets Studio sync templates and make other workspace changes. For Flow sending alone,
              choose Send only.
            </p>
            {link('https://fairmailer.com/dashboard/keys?integration=salesforce', 'Open FairMailer API keys')}
            <a href="https://fairmailer.com/signup" target="_blank" rel="noopener noreferrer">
              Create a FairMailer account
            </a>
            <small>
              <LockKeyhole size={14} /> Never paste your key into this guide, a Flow or a message.
            </small>
          </>
        )}
        {step === 2 && (
          <>
            <p>
              In Setup, open <b>Named Credentials → External Credentials → FairMailer</b>.
            </p>
            {lexOrigin && link(lexOrigin + '/lightning/setup/NamedCredential/home', 'Open Salesforce Setup')}
            <p>
              Under <b>Principals</b>, edit <b>FairMailer</b>. Add an authentication parameter with this exact
              name.
            </p>
            <div className="fm-checks">
              <div>
                <code>ApiKey</code>
                <button
                  className="fm-btn fm-btn-secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText('ApiKey');
                      setCopy('Copied');
                    } catch {
                      setCopy('Select ApiKey to copy');
                    }
                  }}
                >
                  {copy}
                </button>
              </div>
            </div>
            <p>
              Paste the key into <b>Value</b> in Salesforce and save. Updating this shared credential affects
              everyone using it.
            </p>
            {c?.issue === 'credential' && (
              <p>
                Ask your admin to confirm you have <b>FairMailer Connect</b> or equivalent principal access.
              </p>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <p role="status">{checking ? 'Checking access without sending email…' : guidance(c)}</p>
            {!checking && <ConnectionChecks info={c} />}
            {!checking &&
              ready &&
              c.domainsChecked &&
              !c.domains.some((d) => d.status === 'verified') &&
              link('https://fairmailer.com/dashboard/domains', 'Verify a sender domain')}
            {!checking && ready && !c.keyKind && (
              <p>Key type unavailable. You can preview locally without sending.</p>
            )}
            {!checking && (c?.issue === 'invalid' || c?.needsManageScope) && (
              <button className="fm-btn fm-btn-secondary" onClick={() => next(1)}>
                Review API key settings
              </button>
            )}
            {!checking && c?.issue === 'credential' && (
              <>
                <p>
                  Admin setup · Assign <b>FairMailer Connect</b> to approved users. For older installations,
                  enable <b>FairMailer – FairMailer</b> under External Credential Principal Access in the
                  appropriate permission set.
                </p>
                {lexOrigin && link(lexOrigin + '/lightning/setup/PermSets/home', 'Open permission sets')}
              </>
            )}
            {!checking && !ready && (
              <details>
                <summary>Technical details</summary>
                <p>
                  Connection check · {c?.statusCode ? 'HTTP ' + c.statusCode : 'No confirmed HTTP response'} ·{' '}
                  {c?.issue || 'Check key access'}
                </p>
              </details>
            )}
          </>
        )}
      </div>
      <div className="fm-modal-footer">
        <button
          className="fm-btn fm-btn-ghost"
          onClick={step === 1 || (ready && step === 3) ? onClose : () => next(step - 1)}
        >
          {step === 1 || (ready && step === 3) ? 'Close' : 'Back'}
        </button>
        {step === 3 && ready && (
          <button className="fm-btn fm-btn-secondary" disabled={checking} onClick={verify}>
            Recheck
          </button>
        )}
        <button
          className="fm-btn fm-btn-primary"
          disabled={checking}
          onClick={step === 1 ? () => next(2) : step === 3 && ready ? onTry : verify}
        >
          {step === 1
            ? 'I have a key'
            : checking
              ? 'Checking…'
              : step === 2
                ? 'Verify connection'
                : ready
                  ? 'Try a sample email'
                  : 'Try again'}{' '}
          <ArrowRight size={14} />
        </button>
      </div>
    </dialog>
  );
}
