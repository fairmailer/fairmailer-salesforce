import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { salesforceBridge } from '../bridge/salesforceBridge';
import { guidance, preferences } from '../state/onboarding';
import type { ConnectionInfo } from '../types/template';
import { ConnectionChecks } from './Welcome';
import { CopyButton, Dialog } from './ui';

interface Props {
  lexOrigin?: string;
  user: string;
  connection: ConnectionInfo | null;
  checking: boolean;
  onRefreshConnection: () => Promise<void>;
  onClose: () => void;
  onTry: () => void;
}

function OutLink({ href, children }: { href: string; children: string }) {
  return (
    <a className="fm-btn is-outline" href={href} target="_blank" rel="noopener noreferrer">
      {children} <ExternalLink size={15} />
    </a>
  );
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
  const native = salesforceBridge.isSalesforce;
  const [opening, setOpening] = useState(false);
  const [manual, setManual] = useState(false);
  const [step, setStep] = useState(c?.connected ? 3 : prefs.read('step') === '2' ? 2 : 1);
  const ready = c?.connected && !c.needsManageScope;
  const refused = c?.needsManageScope || ['invalid', 'access', 'wrong_app', 'plan'].includes(c?.issue ?? '');
  const next = (n: number) => {
    prefs.write('step', String(n));
    setStep(n);
  };
  useEffect(() => {
    if (ready) setStep(3);
  }, [ready]);
  const verify = () => {
    setStep(3);
    void onRefreshConnection();
  };
  /** Salesforce asks for the key in its own dialog, so the key never passes through this page. */
  const openKeyDialog = async () => {
    next(2);
    if (!native) return;
    setOpening(true);
    try {
      if (await salesforceBridge.openKeyDialog()) verify();
    } catch {
      setManual(true);
    } finally {
      setOpening(false);
    }
  };
  const askForKey = step === 1 || (step === 2 && native);
  const title =
    step === 1
      ? 'Create an API key'
      : step === 2
        ? 'Save the key in Salesforce'
        : checking
          ? 'Checking your connection'
          : ready
            ? 'FairMailer is connected'
            : 'Check your setup';
  const done = ready && step === 3;

  return (
    <Dialog
      title={title}
      onClose={onClose}
      steps={
        !done && (
          <ol className="fm-steps" aria-label="Setup steps">
            {['Create key', 'Save key', 'Verify'].map((label, i) => (
              <li key={label} className={i < step ? 'is-reached' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
                {label}
              </li>
            ))}
          </ol>
        )
      }
      footer={
        <>
          {done ? (
            <button type="button" className="fm-btn" disabled={checking} onClick={verify}>
              Check again
            </button>
          ) : (
            step > 1 && (
              <button type="button" className="fm-btn" onClick={() => next(step - 1)}>
                Back
              </button>
            )
          )}
          {native && step === 3 && (ready || refused) && (
            <button type="button" className="fm-btn" disabled={checking || opening} onClick={() => void openKeyDialog()}>
              Replace key
            </button>
          )}
          <button
            type="button"
            className="fm-btn fm-primary"
            disabled={checking || opening}
            onClick={askForKey ? () => void openKeyDialog() : done ? onTry : verify}
          >
            {opening
              ? 'Waiting for Salesforce…'
              : checking
                ? 'Checking…'
                : askForKey
                  ? native
                    ? 'Paste API key'
                    : 'I have a key'
                  : step === 2
                    ? 'Verify connection'
                    : ready
                      ? 'Try a sample email'
                      : 'Try again'}
          </button>
        </>
      }
    >
      {!checking && !ready && c?.accessUrl && (
        <div className="fm-access">
          <p>
            <b>First, give yourself access.</b> Select <b>Manage Assignments</b>, then <b>Add Assignment</b>, and
            choose your name. This lets you use the saved key.
          </p>
          <div className="fm-actions">
            <OutLink href={c.accessUrl}>Assign FairMailer Admin Full</OutLink>
          </div>
        </div>
      )}
      {step === 1 && (
        <>
          <p>Open FairMailer, check these settings, then create the key and copy it.</p>
          <dl className="fm-facts">
            <div>
              <dt>Name</dt>
              <dd>Salesforce</dd>
            </div>
            <div>
              <dt>Use this key in</dt>
              <dd>FairMailer for Salesforce</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>Test</dd>
            </div>
            <div>
              <dt>Access</dt>
              <dd>Manage</dd>
            </div>
          </dl>
          <p>
            Manage access lets Studio sync templates and make other workspace changes. If you only send from
            Flow, choose Send only.
          </p>
          <div className="fm-actions">
            <OutLink href="https://fairmailer.com/dashboard/keys?integration=salesforce">Open API keys</OutLink>
            <a className="fm-btn" href="https://fairmailer.com/signup" target="_blank" rel="noopener noreferrer">
              Create an account
            </a>
          </div>
          <p className="fm-note">Paste your key only in the Salesforce credential dialog.</p>
        </>
      )}
      {step === 2 && (
        <>
          {native && (
            <>
              <p>
                Paste your key in the Salesforce dialog, then select <b>Save and verify</b>.
              </p>
              {manual && (
                <p role="alert" className="is-warning">
                  The dialog could not open. Use the manual steps instead.
                </p>
              )}
            </>
          )}
          <details open={manual || !native}>
            <summary>Set it up manually in Salesforce</summary>
            <div className="fm-details">
              <ol className="fm-how">
                <li>
                  In Setup, open <b>Named Credentials</b>, then <b>External Credentials</b>, then <b>FairMailer</b>.
                </li>
                <li>
                  Under <b>Principals</b>, edit <b>FairMailer</b>.
                </li>
                <li>Add an authentication parameter with this exact name, paste your key as its value, and save.</li>
              </ol>
              <div className="fm-copies">
                <div>
                  <div>
                    <span>Parameter name</span>
                    <code>ApiKey</code>
                  </div>
                  <CopyButton value="ApiKey" />
                </div>
              </div>
              <p>Everyone who uses this credential shares the key.</p>
              {c?.issue === 'credential' && (
                <p>
                  Ask your admin to confirm you have the <b>FairMailer Admin Full</b> permission set group, or{' '}
                  <b>FairMailer Connect</b>.
                </p>
              )}
              <div className="fm-actions">
                {lexOrigin && (
                  <OutLink href={lexOrigin + '/lightning/setup/NamedCredential/home'}>Open Salesforce Setup</OutLink>
                )}
                {native && (
                  <button type="button" className="fm-btn is-outline" disabled={checking || opening} onClick={verify}>
                    Verify saved key
                  </button>
                )}
              </div>
            </div>
          </details>
        </>
      )}
      {step === 3 && (
        <>
          <p role="status">
            {checking
              ? 'This does not send an email.'
              : ready && c.plan
                ? `${c.plan} plan${typeof c.remaining === 'number' && typeof c.limit === 'number' ? `, ${c.remaining.toLocaleString()} of ${c.limit.toLocaleString()} emails left` : ''}.`
                : guidance(c)}
          </p>
          {!checking && <ConnectionChecks info={c} />}
          {!checking && ready && c.domainsChecked && !c.domains.some((d) => d.status === 'verified') && (
            <div className="fm-actions">
              <OutLink href="https://fairmailer.com/dashboard/domains">Verify a sender domain</OutLink>
            </div>
          )}
          {!checking && ready && !c.keyKind && <p>Key type unavailable. You can still preview emails here.</p>}
          {!checking && refused && (
            <div className="fm-actions">
              <button type="button" className="fm-btn is-outline" onClick={() => next(1)}>
                Review key settings
              </button>
            </div>
          )}
          {!checking && c?.issue === 'credential' && !c.accessUrl && (
            <>
              <p>
                An admin can assign the <b>FairMailer Admin Full</b> permission set group, or{' '}
                <b>FairMailer Connect</b> to people who only send. In older installations, enable{' '}
                <b>FairMailer – FairMailer</b> under External Credential Principal Access in the right permission
                set.
              </p>
              {lexOrigin && (
                <div className="fm-actions">
                  <OutLink href={lexOrigin + '/lightning/setup/PermSets/home'}>Open permission sets</OutLink>
                </div>
              )}
            </>
          )}
          {!checking && !ready && (
            <details>
              <summary>Technical details</summary>
              <p>
                {c?.statusCode ? 'HTTP ' + c.statusCode : 'No confirmed HTTP response'}. Reason:{' '}
                {c?.issue || 'check key access'}.
              </p>
            </details>
          )}
        </>
      )}
    </Dialog>
  );
}
