import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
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
import { STARTER_PRESETS, type StarterPreset } from '../data/starters';
import fairMailerLogo from '../assets/fairmailer-logo.png';
import type { ConnectionInfo, SyncStatus, TemplateRecord } from '../types/template';

interface TemplateLibraryProps {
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
      </header>

      <div className="fm-connection-bar">
        {connection?.connected ? (
          <div className="fm-conn-pill is-ok">
            <CheckCircle2 size={14} />
            <span>
              Connected to FairMailer · <strong>{connection.plan || 'Active'}</strong>
              {typeof connection.remaining === 'number' && typeof connection.limit === 'number'
                ? ` (${connection.remaining.toLocaleString()} / ${connection.limit.toLocaleString()} emails remaining)`
                : ''}
            </span>
          </div>
        ) : (
          <div className="fm-conn-pill is-warn">
            <AlertTriangle size={14} />
            <span>
              {connection?.needsManageScope
                ? 'API key has send-only scope. Use a manage scope key in External Credentials to sync templates.'
                : connection?.error ||
                  'External Credential not connected yet — click Setup Guide to connect in 60 seconds.'}
            </span>
          </div>
        )}
        <div className="fm-conn-actions">
          <button type="button" className="fm-btn fm-btn-secondary fm-btn-sm" onClick={onOpenSetup}>
            <Settings2 size={13} /> Setup Guide
          </button>
          <button type="button" className="fm-btn fm-btn-ghost fm-btn-sm" onClick={onRefreshConnection}>
            <RefreshCw size={13} /> Verify
          </button>
        </div>
      </div>

      {templates.length === 0 ? (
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
                      srcDoc={tpl.html || '<p style="font-family:sans-serif;padding:16px;color:#64748b;">No preview</p>'}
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
                      <div className="fm-template-error" title={tpl.lastSyncError}>
                        {tpl.lastSyncError}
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
