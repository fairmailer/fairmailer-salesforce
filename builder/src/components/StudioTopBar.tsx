import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Code,
  Eye,
  FileText,
  Monitor,
  Redo2,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Undo2,
  Workflow,
} from 'lucide-react';
import { isValidSlug } from '../compiler/compileEmail';
import type { ConnectionInfo, SObjectOption, SyncStatus } from '../types/template';

export type StudioViewMode = 'edit' | 'desktop' | 'mobile' | 'html' | 'text';

interface StudioTopBarProps {
  name: string;
  slug: string;
  targetObject: string;
  objects: SObjectOption[];
  syncStatus: SyncStatus;
  dirty: boolean;
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewMode: StudioViewMode;
  useSamplePreview: boolean;
  connection: ConnectionInfo | null;
  onBack: () => void;
  onNameChange: (name: string) => void;
  onSlugChange: (slug: string) => void;
  onTargetObjectChange: (obj: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onViewModeChange: (mode: StudioViewMode) => void;
  onToggleSamplePreview: () => void;
  onOpenUseInFlow: () => void;
  onOpenSendTest: () => void;
  onSaveLocal: () => void;
  onSaveAndSync: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  name,
  slug,
  targetObject,
  objects,
  syncStatus,
  dirty,
  saving,
  canUndo,
  canRedo,
  viewMode,
  useSamplePreview,
  connection,
  onBack,
  onNameChange,
  onSlugChange,
  onTargetObjectChange,
  onUndo,
  onRedo,
  onViewModeChange,
  onToggleSamplePreview,
  onOpenUseInFlow,
  onOpenSendTest,
  onSaveLocal,
  onSaveAndSync,
}) => {
  const slugOk = isValidSlug(slug);

  return (
    <header className="fm-topbar">
      <div className="fm-topbar-left">
        <button type="button" className="fm-btn fm-btn-ghost fm-btn-icon" onClick={onBack} title="Back to templates">
          <ArrowLeft size={16} />
        </button>

        <div className="fm-title-stack">
          <input
            type="text"
            className="fm-name-input"
            aria-label="Template Name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Untitled Template"
          />
          <div className="fm-slug-row">
            <span className="fm-slug-prefix">slug:</span>
            <input
              type="text"
              className={`fm-slug-input ${slugOk ? '' : 'is-invalid'}`}
              aria-label="Template Slug"
              value={slug}
              onChange={(e) => onSlugChange(e.target.value.toLowerCase())}
              placeholder="order-confirmation"
            />
            {dirty ? (
              <span className="fm-status-dot is-dirty">Unsaved</span>
            ) : syncStatus === 'Synced' ? (
              <span className="fm-status-dot is-synced">
                <CheckCircle2 size={11} /> Synced
              </span>
            ) : (
              <span className="fm-status-dot is-local">Local</span>
            )}
          </div>
        </div>

        <select
          className="fm-object-select"
          aria-label="Target Salesforce Object"
          value={targetObject}
          onChange={(e) => onTargetObjectChange(e.target.value)}
        >
          <option value="">Generic (No Object)</option>
          {objects.map((o) => (
            <option key={o.apiName} value={o.apiName}>
              {o.label} ({o.apiName})
            </option>
          ))}
        </select>
      </div>

      <div className="fm-topbar-center">
        <div className="fm-segmented" role="tablist" aria-label="Editor view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'edit'}
            className={viewMode === 'edit' ? 'is-active' : ''}
            onClick={() => onViewModeChange('edit')}
          >
            <Eye size={13} /> Edit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'desktop'}
            className={viewMode === 'desktop' ? 'is-active' : ''}
            onClick={() => onViewModeChange('desktop')}
          >
            <Monitor size={13} /> Desktop
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'mobile'}
            className={viewMode === 'mobile' ? 'is-active' : ''}
            onClick={() => onViewModeChange('mobile')}
          >
            <Smartphone size={13} /> Mobile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'html'}
            className={viewMode === 'html' ? 'is-active' : ''}
            onClick={() => onViewModeChange('html')}
          >
            <Code size={13} /> HTML
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'text'}
            className={viewMode === 'text' ? 'is-active' : ''}
            onClick={() => onViewModeChange('text')}
          >
            <FileText size={13} /> Text
          </button>
        </div>

        <button
          type="button"
          className={`fm-btn fm-btn-pill ${useSamplePreview ? 'is-active' : ''}`}
          onClick={onToggleSamplePreview}
          title="Substitute sample or live record values in preview"
        >
          <Sparkles size={13} /> Live Data
        </button>
      </div>

      <div className="fm-topbar-right">
        <div className="fm-history-btns">
          <button
            type="button"
            className="fm-btn fm-btn-ghost fm-btn-icon"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="fm-btn fm-btn-ghost fm-btn-icon"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={15} />
          </button>
        </div>

        <button
          type="button"
          className="fm-btn fm-btn-secondary"
          onClick={onOpenUseInFlow}
          title="Copy Salesforce Flow Action inputs for this template"
        >
          <Workflow size={13} /> Flow
        </button>

        <button type="button" className="fm-btn fm-btn-secondary" onClick={onOpenSendTest}>
          <Send size={13} /> Test
        </button>

        <button
          type="button"
          className="fm-btn fm-btn-secondary"
          disabled={saving || !slugOk}
          onClick={onSaveLocal}
          title="Save inside Salesforce only"
        >
          <Save size={13} /> Draft
        </button>

        <button
          type="button"
          className="fm-btn fm-btn-primary"
          disabled={saving || !slugOk}
          onClick={onSaveAndSync}
          title={
            connection?.needsManageScope
              ? 'Requires a FairMailer manage API key to sync'
              : 'Save in Salesforce and sync to FairMailer'
          }
        >
          <Cloud size={14} /> {saving ? 'Saving...' : !connection?.connected || connection.needsManageScope ? 'Connect to sync' : 'Save & Sync'}
        </button>
      </div>
    </header>
  );
};
