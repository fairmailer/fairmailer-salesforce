import { AutomationDesk } from './AutomationDesk';
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  Copy,
  Edit3,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { Welcome } from './Welcome';
import { preferences } from '../state/onboarding';
import { STARTER_PRESETS, type StarterPreset } from '../data/starters';
import fairMailerLogo from '../assets/fairmailer-logo.png';
import type { ConnectionInfo, SyncStatus, TemplateRecord } from '../types/template';

interface TemplateLibraryProps {
  user: string;
  checking: boolean;
  templates: TemplateRecord[];
  connection: ConnectionInfo | null;
  importing: boolean;
  seeding: boolean;
  isStandalone: boolean;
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

export const TemplateLibrary: React.FC<TemplateLibraryProps> = ({
  user,
  checking,
  templates,
  connection,
  importing,
  seeding,
  isStandalone,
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
}) => {
  const prefs = preferences(user);
  const recent = templates.find((t) => t.id && t.id === prefs.read('recent'));
  const linked = connection?.connected && !connection.needsManageScope;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SyncStatus>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (statusFilter !== 'ALL' && t.syncStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        (t.targetObject || '').toLowerCase().includes(q)
      );
    });
  }, [templates, search, statusFilter]);

  return (
    <div className="fm-library">
      <header className="fm-library-header">
        <div className="fm-library-brand">
          <div className="fm-brand-mark">
            <img src={fairMailerLogo} alt="FairMailer" className="fm-brand-logo" />
          </div>
          <div>
            <h1>FairMailer Email Templates</h1>
            <p>
              Design transactional templates with Salesforce merge fields and sync directly to FairMailer.
              {isStandalone ? ' (Local Preview Mode)' : ''}
            </p>
          </div>
        </div>

        {linked && (
          <div className="fm-library-actions">
            <button
              type="button"
              className="fm-btn fm-btn-secondary"
              disabled={importing}
              onClick={onImportRemote}
              title="Import templates created on fairmailer.com"
            >
              <CloudDownload size={14} /> {importing ? 'Importing...' : 'Import from FairMailer'}
            </button>
            <button type="button" className="fm-btn fm-btn-primary" onClick={onNewTemplate}>
              <Plus size={15} /> New Template
            </button>
          </div>
        )}
      </header>

      {linked ? (
        <div className="fm-connection-bar">
          <div className="fm-conn-pill is-ok">
            <CheckCircle2 size={15} />
            <span>
              {isStandalone ? 'Local demo' : 'Connected'} ·{' '}
              {connection.keyKind === 'test'
                ? 'Test key'
                : connection.keyKind === 'live'
                  ? 'Live key'
                  : 'Key type unverified'}
              {connection.plan && ' · ' + connection.plan}
              {typeof connection.remaining === 'number' &&
                typeof connection.limit === 'number' &&
                ' · ' +
                  connection.remaining.toLocaleString() +
                  ' / ' +
                  connection.limit.toLocaleString() +
                  ' emails remaining'}
            </span>
          </div>
          <div className="fm-conn-actions">
            <button className="fm-btn fm-btn-secondary" onClick={onOpenSetup}>
              <Settings2 size={14} /> Settings
            </button>
            <button disabled={checking} className="fm-btn fm-btn-ghost" onClick={onRefreshConnection}>
              <RefreshCw size={13} />
              {checking ? 'Checking…' : 'Verify'}
            </button>
          </div>
        </div>
      ) : (
        <Welcome
          checking={checking}
          connection={connection}
          returning={!!prefs.read('connected')}
          progress={prefs.read('step') === '2'}
          setup={onOpenSetup}
          explore={onNewTemplate}
          retry={onRefreshConnection}
        />
      )}
      <AutomationDesk openEditor={onPickStarter} slugs={templates.map(t=>t.slug)}/>
      {recent && (
        <div className="fm-resume">
          <span>
            Continue editing · <strong>{recent.name}</strong>
          </span>
          <button className="fm-btn fm-btn-secondary" onClick={() => onEditTemplate(recent)}>
            Continue editing
          </button>
        </div>
      )}
      {!linked && templates.length > 0 && <h2>Your templates</h2>}
      {templates.length === 0 ? (
        linked && (
          <div className="fm-first-run">
            <div className="fm-first-run-head">
              <div>
                <h2>Start your first Salesforce email template in seconds</h2>
                <p>
                  Load 3 ready-to-use transactional templates into your org or pick any starter layout below.
                </p>
              </div>
              <button
                type="button"
                className="fm-btn fm-btn-primary"
                disabled={seeding}
                onClick={onSeedStarters}
              >
                <Sparkles size={14} /> {seeding ? 'Loading starters...' : 'Load 3 Recommended Starters'}
              </button>
            </div>
            <div className="fm-starter-grid" style={{ padding: 0 }}>
              {STARTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="fm-starter-card"
                  data-starter-id={preset.id}
                  onClick={() => onPickStarter(preset)}
                >
                  <div className="fm-starter-banner" style={{ borderTopColor: preset.accentColor }}>
                    <span
                      className="fm-badge"
                      style={{ color: preset.accentColor, backgroundColor: `${preset.accentColor}16` }}
                    >
                      {preset.category}
                    </span>
                    <span className="fm-starter-obj">{preset.targetObject}</span>
                  </div>
                  <div className="fm-starter-title">
                    <Sparkles size={14} style={{ color: preset.accentColor }} />
                    {preset.name}
                  </div>
                  <p className="fm-starter-desc">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>
        )
      ) : (
        <>
          <div className="fm-library-toolbar">
            <div className="fm-search-box fm-search-wide">
              <Search size={14} />
              <input
                type="text"
                placeholder="Search by name, slug, subject, or Salesforce object..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="fm-filter-chips">
              {(['ALL', 'Synced', 'Local', 'Error'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`fm-chip-btn ${statusFilter === st ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'ALL' ? `All (${templates.length})` : st}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="fm-empty-library">
              <Mail size={28} />
              <h3>No templates match &ldquo;{search}&rdquo;</h3>
              <p>Try a different search term or create a new template.</p>
            </div>
          ) : (
            <div className="fm-template-grid">
              {filtered.map((tpl) => (
                <div key={tpl.id || tpl.slug} className="fm-template-card">
                  <div className="fm-template-thumb" onClick={() => onEditTemplate(tpl)}>
                    <iframe
                      title={`Preview ${tpl.name}`}
                      sandbox=""
                      srcDoc={
                        tpl.html ||
                        '<p style="font-family:sans-serif;padding:16px;color:#64748b;">No preview</p>'
                      }
                    />
                    <div className="fm-template-thumb-overlay">
                      <span>Open in Studio</span>
                    </div>
                  </div>

                  <div className="fm-template-meta">
                    <div className="fm-template-title-row">
                      <button
                        type="button"
                        className="fm-template-name-btn"
                        onClick={() => onEditTemplate(tpl)}
                      >
                        {tpl.name}
                      </button>
                      <span className={`fm-sync-badge is-${tpl.syncStatus.toLowerCase()}`}>
                        {tpl.syncStatus}
                      </span>
                    </div>

                    <div className="fm-template-slug">
                      <code>{tpl.slug}</code>
                      {tpl.targetObject && <span className="fm-obj-pill">{tpl.targetObject}</span>}
                    </div>

                    <div className="fm-template-subject" title={tpl.subject}>
                      {tpl.subject}
                    </div>

                    {tpl.lastSyncError && (
                      <div className="fm-template-error">
                        Saved in Salesforce. Check your connection before syncing again.
                      </div>
                    )}

                    <div className="fm-template-footer">
                      <span className="fm-var-count">
                        {tpl.variables.length} {tpl.variables.length === 1 ? 'variable' : 'variables'}
                      </span>
                      <div className="fm-card-actions">
                        <button
                          type="button"
                          className="fm-btn fm-btn-ghost fm-btn-icon"
                          title="Use in Salesforce Flow"
                          aria-label={`Use ${tpl.name} in Flow`}
                          onClick={() => onUseInFlow(tpl)}
                        >
                          <Workflow size={14} />
                        </button>
                        <button
                          type="button"
                          className="fm-btn fm-btn-ghost fm-btn-icon"
                          title="Edit template"
                          aria-label={`Edit ${tpl.name}`}
                          onClick={() => onEditTemplate(tpl)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="fm-btn fm-btn-ghost fm-btn-icon"
                          title="Duplicate template"
                          aria-label={`Duplicate ${tpl.name}`}
                          onClick={() => onDuplicateTemplate(tpl)}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          className="fm-btn fm-btn-ghost fm-btn-icon fm-danger-icon"
                          title="Delete template"
                          aria-label={`Delete ${tpl.name}`}
                          onClick={() => onDeleteTemplate(tpl)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
