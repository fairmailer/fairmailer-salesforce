import { ArrowRight, CheckCircle2, LockKeyhole, PackageCheck } from 'lucide-react';
import type { ConnectionInfo } from '../types/template';
import { guidance } from '../state/onboarding';

export function OrderPreview() {
  return (
    <div className="fm-receipt" aria-label="Sample order confirmation">
      <div>
        <strong>Acme Store</strong>
        <span>Sample email</span>
      </div>
      <PackageCheck size={27} />
      <h3>Thanks for your order, Sarah!</h3>
      <p>We’ve received your order and will let you know when it ships.</p>
      <div>
        <span>Order #1042</span>
        <strong>$129.00</strong>
      </div>
    </div>
  );
}

export function Welcome({
  connection,
  checking,
  returning,
  progress,
  setup,
  explore,
  retry,
}: {
  connection: ConnectionInfo | null;
  checking: boolean;
  returning: boolean;
  progress: boolean;
  setup: () => void;
  explore: () => void;
  retry: () => void;
}) {
  const retryable = connection?.issue === 'unavailable';
  return (
    <section className="fm-welcome">
      <div>
        <div className="fm-eyebrow">{returning ? 'Connection needs attention' : 'Get started'}</div>
        <h2>{returning ? 'Reconnect to sync your templates' : 'Let’s design your first email'}</h2>
        <p>
          Start with an order confirmation or build your own. You can edit and save drafts in Salesforce
          before connecting.
        </p>
        <p role="status">{guidance(connection)}</p>
        <div className="fm-steps-actions">
          <button
            className="fm-btn fm-btn-primary"
            disabled={!connection || checking}
            onClick={retryable ? retry : setup}
          >
            {checking
              ? 'Checking…'
              : retryable
                ? 'Try again'
                : progress
                  ? 'Continue setup'
                  : 'Connect FairMailer'}{' '}
            <ArrowRight size={15} />
          </button>
          <button className="fm-btn fm-btn-secondary" onClick={explore}>
            Explore templates
          </button>
          {retryable && (
            <button className="fm-btn fm-btn-ghost" onClick={setup}>
              Setup
            </button>
          )}
        </div>
        <small>
          <LockKeyhole size={13} /> Save your key only in Salesforce External Credentials.
        </small>
      </div>
      <OrderPreview />
    </section>
  );
}

export function ConnectionChecks({ info }: { info: ConnectionInfo | null }) {
  const verified = info?.domains.find((d) => d.status === 'verified');
  const checks = [
    ['Salesforce credential', info?.connected ? 'Accessible' : 'Check access', info?.connected],
    ['API authentication', info?.connected ? 'Verified' : 'Unverified', info?.connected],
    [
      'Template sync',
      info?.keyScope === 'manage' ? 'Manage' : info?.keyScope === 'read' ? 'Read only' : 'Unverified',
      info?.keyScope === 'manage',
    ],
    [
      'Sender domain',
      verified?.domain || (info?.domainsChecked ? 'Verify a domain' : 'Unverified'),
      !!verified,
    ],
  ] as const;
  return (
    <div className="fm-checks">
      {checks.map(([label, value, ok]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>
            {ok && <CheckCircle2 size={14} />}
            {value}
          </strong>
        </div>
      ))}
    </div>
  );
}
