import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { StarterPreset } from '../data/starters';
import { guidance } from '../state/onboarding';
import type { ConnectionInfo, SyncStatus, TemplateRecord } from '../types/template';
import { StarterGrid } from './StarterGalleryModal';
import { EmailThumb, Menu, Status, statusLabel } from './ui';

interface TemplateLibraryProps {
  templates: TemplateRecord[];
  recentId: string | null;
  connection: ConnectionInfo | null;
  checking: boolean;
  importing: boolean;
  seeding: boolean;
  onNewTemplate: () => void;
  onPickStarter: (preset: StarterPreset) => void;
  onSeedStarters: () => void;
  onEditTemplate: (tpl: TemplateRecord) => void;
  onDuplicateTemplate: (tpl: TemplateRecord) => void;
  onDeleteTemplate: (tpl: TemplateRecord) => void;
  onUseInFlow: (tpl: TemplateRecord) => void;
  onImportRemote: () => void;
  onOpenSetup: () => void;
  onRefreshConnection: () => void;
}

const FILTERS: ('ALL' | SyncStatus)[] = ['ALL', 'Synced', 'Local', 'Error'];

export function TemplateLibrary({
  templates,
  recentId,
  connection,
  checking,
  importing,
  seeding,
  onNewTemplate,
  onPickStarter,
  onSeedStarters,
  onEditTemplate,
  onDuplicateTemplate,
  onDeleteTemplate,
  onUseInFlow,
  onImportRemote,
  onOpenSetup,
  onRefreshConnection,
}: TemplateLibraryProps) {
  const linked = connection?.connected && !connection.needsManageScope;
  const retryable = connection?.issue === 'unavailable';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | SyncStatus>('ALL');

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates
      .filter((t) => filter === 'ALL' || t.syncStatus === filter)
      .filter((t) => !q || `${t.name} ${t.slug} ${t.subject} ${t.targetObject || ''}`.toLowerCase().includes(q))
      .sort((a, b) => Number(b.id === recentId) - Number(a.id === recentId));
  }, [templates, search, filter, recentId]);

  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Templates</h1>
        <div className="fm-actions">
          {linked && (
            <button type="button" className="fm-btn" disabled={importing} onClick={onImportRemote}>
              {importing ? 'Importing…' : 'Import from FairMailer'}
            </button>
          )}
          <button type="button" className="fm-btn fm-primary" onClick={onNewTemplate}>
            New template
          </button>
        </div>
      </div>

      {connection && !linked && (
        <div className="fm-notice" role="status">
          <p>{checking ? 'Checking your connection…' : guidance(connection)} You can keep editing drafts.</p>
          <button
            type="button"
            className="fm-btn is-outline"
            disabled={checking}
            onClick={retryable ? onRefreshConnection : onOpenSetup}
          >
            {retryable ? 'Check again' : 'Connect FairMailer'}
          </button>
        </div>
      )}

      {templates.length === 0 ? (
        <section className="fm-first">
          <p>
            Choose a design to start with, or{' '}
            <button type="button" className="fm-link" disabled={seeding} onClick={onSeedStarters}>
              {seeding ? 'adding three starters…' : 'add three starters to your org'}
            </button>
            .
          </p>
          <StarterGrid onSelect={onPickStarter} />
        </section>
      ) : (
        <>
          <div className="fm-toolbar">
            <div className="fm-filters" role="group" aria-label="Filter by status">
              {FILTERS.map((f) => (
                <button key={f} type="button" className="fm-btn" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === 'ALL' ? 'All' : statusLabel(f)}
                </button>
              ))}
            </div>
            <label className="fm-search">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search templates"
                placeholder="Search templates"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="fm-none">
              <p>No templates match</p>
              <button
                type="button"
                className="fm-link"
                onClick={() => {
                  setSearch('');
                  setFilter('ALL');
                }}
              >
                Show all templates
              </button>
            </div>
          ) : (
            <div className="fm-cards">
              {shown.map((tpl, i) => (
                <article key={tpl.id || tpl.slug} className="fm-card">
                  <button type="button" className="fm-card-open" aria-label={`Open ${tpl.name}`} onClick={() => onEditTemplate(tpl)}>
                    <EmailThumb html={tpl.html} title={tpl.name} lazy={i > 8} />
                  </button>
                  <div className="fm-card-meta">
                    <div>
                      <h2>{tpl.name}</h2>
                      <p>
                        {tpl.targetObject || 'No object'}
                        <Status status={tpl.syncStatus} />
                      </p>
                      {tpl.lastSyncError && <small>Saved in Salesforce. Check your connection, then sync again.</small>}
                    </div>
                    <Menu
                      up
                      label={`More actions for ${tpl.name}`}
                      items={[
                        { label: 'Use in Flow', onSelect: () => onUseInFlow(tpl) },
                        { label: 'Duplicate', onSelect: () => onDuplicateTemplate(tpl) },
                        { label: 'Delete', danger: true, onSelect: () => onDeleteTemplate(tpl) },
                      ]}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
