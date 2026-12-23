import { Check } from 'lucide-react';
import type { ConnectionInfo } from '../types/template';
import { guidance } from '../state/onboarding';
import { Logo } from './AppHeader';

export function Clouds() {
  const back = [[40, 250, 130], [230, 290, 120], [420, 350, 110], [620, 370, 110], [820, 360, 120], [1010, 310, 120], [1210, 250, 150], [1410, 190, 150]];
  const front = [[-10, 350, 140], [170, 390, 120], [360, 430, 120], [560, 440, 110], [760, 440, 120], [960, 420, 130], [1170, 380, 150], [1400, 330, 170]];
  const draw = (list: number[][]) => list.map(([cx, cy, r]) => <circle key={cx} cx={cx} cy={cy} r={r} />);
  return (
    <svg className="fm-clouds" aria-hidden="true" viewBox="0 0 1440 360" preserveAspectRatio="xMidYMax slice">
      <g fill="#EDF7FF">{draw(back)}</g>
      <g fill="#FFFFFF">{draw(front)}</g>
    </svg>
  );
}

function OrderPreview() {
  return (
    <div className="fm-receipt" role="img" aria-label="Sample order confirmation email">
      <strong>Acme Store</strong>
      <h2>Thanks for your order, Sarah!</h2>
      <p>We have received your order and will let you know when it ships.</p>
      <dl>
        <div>
          <dt>Order</dt>
          <dd>#1042</dd>
        </div>
        <div>
          <dt>Total paid</dt>
          <dd>$129.00</dd>
        </div>
      </dl>
      <span className="fm-receipt-cta">Track your order</span>
    </div>
  );
}

export function Welcome({
  connection,
  checking,
  returning,
  progress,
  onSetup,
  onStart,
  onRetry,
}: {
  connection: ConnectionInfo | null;
  checking: boolean;
  returning: boolean;
  progress: boolean;
  onSetup: () => void;
  onStart: () => void;
  onRetry: () => void;
}) {
  const retryable = connection?.issue === 'unavailable';
  // A missing credential is expected before setup, so it is not reported as a problem.
  const problem = connection && (returning || progress || (connection.issue && connection.issue !== 'credential'));
  return (
    <main className="fm-welcome">
      <svg className="fm-path" aria-hidden="true" width="420" height="260" viewBox="0 0 420 260">
        <path d="M4 128C60 40 150 20 196 66c36 38-4 84-36 60-34-26 18-92 104-78 40 6 66 26 88 48" />
      </svg>
      <span className="fm-path fm-path-plane" aria-hidden="true">
        <Logo size={92} />
      </span>
      <div className="fm-welcome-copy">
        <h1>Design your first email</h1>
        <p>
          Start with an order confirmation and save it in Salesforce. Connect FairMailer when you are ready to
          send.
        </p>
        <div className="fm-actions">
          <button type="button" className="fm-btn fm-primary is-large" onClick={onStart}>
            Start designing
          </button>
          <button
            type="button"
            className="fm-btn is-large is-pale"
            disabled={checking}
            onClick={retryable ? onRetry : onSetup}
          >
            {checking
              ? 'Checking…'
              : retryable
                ? 'Check connection again'
                : returning
                  ? 'Reconnect FairMailer'
                  : progress
                    ? 'Continue setup'
                    : 'Connect FairMailer'}
          </button>
        </div>
        <small role="status">
          {problem && !checking ? guidance(connection) : 'Your API key stays in Salesforce External Credentials.'}
        </small>
      </div>
      <OrderPreview />
    </main>
  );
}

export function ConnectionChecks({ info }: { info: ConnectionInfo | null }) {
  const verified = info?.domains.find((d) => d.status === 'verified');
  const checks = [
    ['Salesforce credential', info?.connected ? 'Accessible' : 'Check access', info?.connected],
    ['API key', info?.connected ? 'Accepted' : 'Not verified', info?.connected],
    [
      'Template sync',
      info?.keyScope === 'manage' ? 'Allowed' : info?.keyScope === 'read' ? 'Read only' : 'Not verified',
      info?.keyScope === 'manage',
    ],
    [
      'Sender domain',
      verified?.domain || (info?.domainsChecked ? 'None verified' : 'Not verified'),
      !!verified,
    ],
  ] as const;
  return (
    <dl className="fm-facts">
      {checks.map(([label, value, ok]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={ok ? 'is-ok' : ''}>
            {ok && <Check size={16} />}
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
