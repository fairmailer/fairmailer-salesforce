import { Check } from 'lucide-react';
import type { ConnectionInfo, SampleRecordPayload } from '../types/template';
import { guidance } from '../state/onboarding';
import type { Personalization } from '../state/personalization';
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

interface Sample {
  from: string;
  title: string;
  body: string;
  rows: [string, string][];
  action?: string;
}

/** Shows a real record when the org has one, so the first email already feels like theirs. */
function sampleFor(
  example: Personalization['example'],
  record: SampleRecordPayload | null | undefined,
  orgName: string | undefined,
): Sample {
  if (example)
    return {
      from: orgName || 'Your organization',
      title: example.title,
      body: example.body,
      rows: [[example.label, example.value]],
    };
  const from = orgName?.trim() || 'Acme Store';
  if (!record)
    return {
      from,
      title: 'Thanks for your order, Sarah!',
      body: 'We have received your order and will let you know when it ships.',
      rows: [
        ['Order', '#1042'],
        ['Total paid', '$129.00'],
      ],
      action: 'Track your order',
    };
  const { objectApiName: object, label, values = {} } = record;
  const value = (...paths: string[]) => paths.map((p) => values[`${object}.${p}`]).find(Boolean) || '';
  const first = value('FirstName', 'BillToContact.FirstName', 'Contact.FirstName') || label.split(' ')[0] || 'there';
  const detail = value('Email', 'Account.Name', 'Company', 'Subject', 'TotalAmount');
  const rows: [string, string][] = [[object, label]];
  if (detail) rows.push(['Details', detail]);
  if (object === 'Order')
    return {
      from,
      title: `Thanks for your order, ${first}!`,
      body: `We received order #${value('OrderNumber') || label} and will let you know when it ships.`,
      rows,
      action: 'Track your order',
    };
  if (object === 'Case')
    return {
      from,
      title: `Update on case #${value('CaseNumber') || label}`,
      body: value('Subject') || 'Our support team has posted an update on your request.',
      rows,
    };
  return { from, title: `Welcome to ${from}, ${first}!`, body: 'We are glad you are here. Reply if you need anything.', rows };
}

export function Welcome({
  example,
  sampleRecord,
  orgName,
  connection,
  checking,
  returning,
  progress,
  onSetup,
  onStart,
  onBrowse,
  onRetry,
  onChangeFocus,
}: {
  example?: Personalization['example'];
  sampleRecord?: SampleRecordPayload | null;
  orgName?: string;
  connection: ConnectionInfo | null;
  checking: boolean;
  returning: boolean;
  progress: boolean;
  onSetup: () => void;
  onStart: () => void;
  onBrowse: () => void;
  onRetry: () => void;
  onChangeFocus: () => void;
}) {
  const retryable = connection?.issue === 'unavailable';
  // A missing credential is expected before setup, so it is not reported as a problem.
  const problem = connection && (returning || progress || (connection.issue && connection.issue !== 'credential'));
  const sample = sampleFor(example, sampleRecord, orgName);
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
          {!example && sampleRecord
            ? `Start with a real ${sampleRecord.objectApiName.replace(/__c$/, '')} from your org.`
            : 'Start with an example and make it yours.'}{' '}
          Save drafts in Salesforce, then connect FairMailer when you are ready to send.
        </p>
        <div className="fm-actions">
          <button type="button" className="fm-btn fm-primary is-large" onClick={onStart}>
            {example ? example.action : sampleRecord ? 'Preview with a real record' : 'Start designing'}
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
        <div className="fm-welcome-more">
          <button type="button" className="fm-link" onClick={onBrowse}>
            Browse all designs
          </button>
          <button type="button" className="fm-link" onClick={onChangeFocus}>
            Change examples
          </button>
        </div>
      </div>
      <div className="fm-receipt" role="img" aria-label={`Sample email: ${sample.title}`}>
        <strong>{sample.from}</strong>
        <h2>{sample.title}</h2>
        <p>{sample.body}</p>
        <dl>
          {sample.rows.map(([label, text]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        {sample.action && <span className="fm-receipt-cta">{sample.action}</span>}
      </div>
    </main>
  );
}

export function ConnectionChecks({ info }: { info: ConnectionInfo | null }) {
  const verified = info?.domains.find((d) => d.status === 'verified');
  // A reply with a status code proves Salesforce could use the credential, even when the key was refused.
  const reached = Boolean(info?.connected || info?.statusCode);
  const checks = [
    ['Salesforce credential', reached ? 'Accessible' : 'Check access', reached],
    [
      'API key',
      info?.connected
        ? 'Accepted'
        : info?.issue === 'wrong_app'
          ? 'Made for another app'
          : info?.issue === 'plan'
            ? 'Needs a Salesforce plan'
            : info?.issue === 'access'
              ? 'Send only or restricted'
              : info?.issue === 'invalid'
                ? 'Rejected'
                : 'Not verified',
      info?.connected,
    ],
    [
      'Template sync',
      info?.keyScope === 'manage'
        ? 'Allowed'
        : info?.keyScope === 'read'
          ? 'Read only'
          : info?.needsManageScope || info?.issue === 'access'
            ? 'Needs a Manage key'
            : 'Not verified',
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
