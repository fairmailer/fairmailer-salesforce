import React from 'react';
import { ArrowLeft, Redo2, Undo2 } from 'lucide-react';
import type { SyncStatus } from '../types/template';
import { Menu, Status } from './ui';

export type StudioViewMode = 'edit' | 'desktop' | 'mobile' | 'html' | 'text';

interface StudioTopBarProps {
  name: string;
  syncStatus: SyncStatus;
  dirty: boolean;
  saving: boolean;
  linked: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewMode: StudioViewMode;
  onBack: () => void;
  onNameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onViewModeChange: (mode: StudioViewMode) => void;
  onOpenUseInFlow: () => void;
  onOpenSendTest: () => void;
  onOpenSetup: () => void;
  onSaveLocal: () => void;
  onSaveAndSync: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  name,
  syncStatus,
  dirty,
  saving,
  linked,
  canUndo,
  canRedo,
  viewMode,
  onBack,
  onNameChange,
  onUndo,
  onRedo,
  onViewModeChange,
  onOpenUseInFlow,
  onOpenSendTest,
  onOpenSetup,
  onSaveLocal,
  onSaveAndSync,
}) => {
  const previewing = viewMode === 'desktop' || viewMode === 'mobile';
  return (
    <header className="fm-topbar">
      <div className="fm-topbar-side">
        <button type="button" className="fm-btn fm-icon" onClick={onBack} aria-label="Back to templates">
          <ArrowLeft size={20} />
        </button>
        <input
          type="text"
          className="fm-name-input"
          aria-label="Template name"
          value={name}
          size={Math.min(32, Math.max(8, name.length))}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="Untitled template"
        />
        <Status status={syncStatus} dirty={dirty} />
      </div>

      <div className="fm-segmented" role="group" aria-label="Mode">
        <button type="button" aria-pressed={viewMode === 'edit'} onClick={() => onViewModeChange('edit')}>
          Edit
        </button>
        <button
          type="button"
          aria-pressed={previewing}
          onClick={() => !previewing && onViewModeChange('desktop')}
        >
          Preview
        </button>
      </div>

      <div className="fm-topbar-side is-end">
        <button type="button" className="fm-btn fm-icon" onClick={onUndo} disabled={!canUndo} title="Undo" aria-label="Undo">
          <Undo2 size={18} />
        </button>
        <button type="button" className="fm-btn fm-icon" onClick={onRedo} disabled={!canRedo} title="Redo" aria-label="Redo">
          <Redo2 size={18} />
        </button>
        <Menu
          label="More actions"
          items={[
            { label: 'Use in Flow', onSelect: onOpenUseInFlow },
            linked
              ? { label: 'Save draft only', onSelect: onSaveLocal, disabled: saving }
              : { label: 'Connect FairMailer', onSelect: onOpenSetup },
            { label: 'View HTML', onSelect: () => onViewModeChange('html') },
            { label: 'View plain text', onSelect: () => onViewModeChange('text') },
          ]}
        />
        <button type="button" className="fm-btn" onClick={onOpenSendTest}>
          Send test
        </button>
        <button
          type="button"
          className="fm-btn fm-primary"
          disabled={saving}
          onClick={linked ? onSaveAndSync : onSaveLocal}
        >
          {saving ? 'Saving…' : linked ? 'Save & sync' : 'Save draft'}
        </button>
      </div>
    </header>
  );
};
