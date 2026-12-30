import { Check as Tick, TriangleAlert } from 'lucide-react';
import { count } from '../data/statusText';
import type { Check } from '../state/review';
import { Dialog } from './ui';

export function PublishDialog({
  name,
  slug,
  live,
  linked,
  busy,
  error,
  checks,
  onFix,
  onSendTest,
  onPublish,
  onSaveLocal,
  onConnect,
  onClose,
}: {
  name: string;
  slug: string;
  live: boolean;
  linked: boolean;
  busy: boolean;
  error: string;
  checks: Check[];
  onFix: (check: Check) => void;
  onSendTest: () => void;
  onPublish: () => void;
  onSaveLocal: () => void;
  onConnect: () => void;
  onClose: () => void;
}) {
  const open = checks.filter((c) => !c.ok);
  const blocked = open.some((c) => c.blocks);
  return (
    <Dialog
      title={live ? 'Publish your changes' : 'Publish this email'}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="fm-btn" disabled={busy} onClick={onSendTest}>
            Send test
          </button>
          {linked ? (
            <button type="button" className="fm-btn fm-primary" disabled={busy || blocked} onClick={onPublish}>
              {busy ? 'Publishing…' : open.length && !blocked ? 'Publish anyway' : 'Publish'}
            </button>
          ) : (
            <button type="button" className="fm-btn fm-primary" disabled={busy} onClick={onConnect}>
              Connect FairMailer
            </button>
          )}
        </>
      }
    >
      <p>
        {live ? (
          <>
            Every Flow that sends <b>{name}</b> uses the new version from now on. The current one stays in version history.
          </>
        ) : (
          <>
            Flows can then send <b>{name}</b> with the ID <code>{slug}</code>.
          </>
        )}
      </p>
      <h3 className="fm-checks-title">{open.length ? `${count(open.length, 'thing')} to look at` : 'Ready to send'}</h3>
      <ul className="fm-checks">
        {[...open, ...checks.filter((c) => c.ok)].map((c) => (
          <li key={c.text} className={c.ok ? '' : 'is-open'}>
            {c.ok ? <Tick size={18} aria-label="Done" /> : <TriangleAlert size={18} aria-label="Check this" />}
            <span>{c.text}</span>
            {c.fix && !c.ok && (
              <button type="button" className="fm-btn is-outline" disabled={busy} onClick={() => onFix(c)}>
                Fix
              </button>
            )}
          </li>
        ))}
      </ul>
      {!linked && !live && (
        <p className="fm-note">
          Only sending campaigns from Salesforce?{' '}
          <button type="button" className="fm-link" disabled={busy || blocked} onClick={onSaveLocal}>
            Save it without FairMailer
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="is-warning">
          {error}
        </p>
      )}
    </Dialog>
  );
}
