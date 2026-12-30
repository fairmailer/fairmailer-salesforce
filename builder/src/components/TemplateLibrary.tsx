import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { StarterPreset } from '../data/starters';
import { guidance } from '../state/onboarding';
import type { ConnectionInfo, SyncStatus, TemplateRecord } from '../types/template';
import type { Focus } from '../state/personalization';
import { FocusLine, StarterGrid } from './StarterGalleryModal';
import { EmailThumb, Menu, Status, statusLabel } from './ui';

interface TemplateLibraryProps {
  templates: TemplateRecord[];
  recentId: string | null;
  connection: ConnectionInfo | null;
  checking: boolean;
  importing: boolean;
  seeding: boolean;
  starters: StarterPreset[];
  picks: StarterPreset[];
  focus?: Focus;
  askForStar: boolean;
  onStarDismissed: () => void;
  onChangeFocus: () => void;
  onNewTemplate: () => void;
  onPickStarter: (preset: StarterPreset) => void;
  onSeedStarters: () => void;
  onEditTemplate: (tpl: TemplateRecord) => void;
  onDuplicateTemplate: (tpl: TemplateRecord) => void;
  onDeleteTemplate: (tpl: TemplateRecord) => void;
  onUseInFlow: (tpl: TemplateRecord) => void;
  onImportRemote: () => void;
  onImportSalesforce: () => void;
  onImportFile: () => void;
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
  starters,
  picks,
  focus,
  askForStar,
  onStarDismissed,
  onChangeFocus,
  onNewTemplate,
  onPickStarter,
  onSeedStarters,
  onEditTemplate,
  onDuplicateTemplate,
  onDeleteTemplate,
  onUseInFlow,
  onImportRemote,
  onImportSalesforce,
  onImportFile,
  onOpenSetup,
  onRefreshConnection,
}: TemplateLibraryProps) {
  const linked = connection?.connected && !connection.needsManageScope;
  const retryable = connection?.issue === 'unavailable';
  const [starHidden, setStarHidden] = useState(false);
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
          <Menu
            label="Import templates"
            text={importing ? 'Importing…' : 'Import'}
            items={[
              { label: 'From Salesforce email templates', disabled: importing, onSelect: onImportSalesforce },
              { label: 'From an HTML file, such as Mailchimp', disabled: importing, onSelect: onImportFile },
              ...(linked ? [{ label: 'From FairMailer', disabled: importing, onSelect: onImportRemote }] : []),
            ]}
          />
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
              {seeding
                ? 'adding starters…'
                : picks.length === 1
                  ? 'add our pick to your org'
                  : `add our ${picks.length === 2 ? 'two' : 'three'} picks to your org`}
            </button>
            .
          </p>
          <StarterGrid starters={starters} onSelect={onPickStarter} />
          <FocusLine focus={focus} onChange={onChangeFocus} />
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
                        <Status status={tpl.syncStatus} released={tpl.released} hasDraft={tpl.hasDraft} />
                      </p>
                      {tpl.lastSyncError && <small>Saved in Salesforce. Check your connection, then publish again.</small>}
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

      {askForStar && !starHidden && (
        <div className="fm-star" role="status">
          <p>
            Enjoying FairMailer?{' '}
            <a href="https://github.com/fairmailer/fairmailer-salesforce" target="_blank" rel="noopener noreferrer">
              Star it on GitHub
            </a>{' '}
            to help others find it.
          </p>
          <button
            type="button"
            className="fm-btn fm-icon is-small"
            aria-label="Hide this message"
            onClick={() => {
              setStarHidden(true);
              onStarDismissed();
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </main>
  );
}
