import { useEffect, useState } from 'react';
import { salesforceBridge } from '../bridge/salesforceBridge';
import type { TemplateContent, TemplateVersion } from '../types/template';
import { Dialog } from './ui';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function HistoryDialog({
  id,
  onRestore,
  onClose,
}: {
  id: string;
  onRestore: (content: TemplateContent) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<TemplateVersion[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    salesforceBridge
      .templateHistory(id)
      .then((h) => active && setVersions(h.versions))
      .catch((e) => active && setError(e instanceof Error ? e.message : 'Salesforce could not load the versions.'));
    return () => {
      active = false;
    };
  }, [id]);

  const restore = async (version: TemplateVersion) => {
    setBusy(version.id);
    setError('');
    try {
      onRestore(await salesforceBridge.readTemplateVersion(version.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Salesforce could not load this version.');
      setBusy('');
    }
  };

  return (
    <Dialog title="Version history" busy={Boolean(busy)} onClose={onClose}>
      <p>Opening an earlier version changes your draft only. People keep receiving the live email until you publish.</p>
      <ul className="fm-versions">
        {versions?.map((v, i) => (
          <li key={v.id}>
            <span>
              {when(v.savedAt)}
              <small>
                {v.savedBy}
                {i === 0 && ', latest published'}
              </small>
            </span>
            <button type="button" className="fm-btn is-outline" disabled={Boolean(busy)} onClick={() => void restore(v)}>
              {busy === v.id ? 'Opening…' : 'Open as draft'}
            </button>
          </li>
        ))}
      </ul>
      {!versions && !error && <p className="fm-note">Loading…</p>}
      {versions?.length === 0 && <p className="fm-note">Versions appear here after you publish.</p>}
      {error && (
        <p role="alert" className="is-warning">
          {error}
        </p>
      )}
    </Dialog>
  );
}
