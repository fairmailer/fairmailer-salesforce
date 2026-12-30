import React from 'react';
import { ArrowLeft, Redo2, Undo2 } from 'lucide-react';
import type { SyncStatus } from '../types/template';
import { Menu, Status, type MenuItem, type SaveState } from './ui';

export type StudioViewMode = 'edit' | 'preview' | 'code';
const VIEWS: [StudioViewMode, string][] = [
  ['edit', 'Edit'],
  ['preview', 'Preview'],
  ['code', 'Code'],
];

interface StudioTopBarProps {
  name: string;
  syncStatus: SyncStatus;
  released: boolean;
  hasDraft: boolean;
  save?: SaveState;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewMode: StudioViewMode;
  menu: MenuItem[];
  onBack: () => void;
  onNameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onRetry: () => void;
  onViewModeChange: (mode: StudioViewMode) => void;
  onOpenSendTest: () => void;
  onPublish: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  name,
  syncStatus,
  released,
  hasDraft,
  save,
  busy,
  canUndo,
  canRedo,
  viewMode,
  menu,
  onBack,
  onNameChange,
  onUndo,
  onRedo,
  onRetry,
  onViewModeChange,
  onOpenSendTest,
  onPublish,
}) => (
  <header className="fm-topbar">
    <div className="fm-topbar-side">
      <button type="button" className="fm-btn fm-icon" onClick={onBack} disabled={busy} aria-label="Back to templates">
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
      <Status status={syncStatus} released={released} hasDraft={hasDraft} save={save ?? 'saved'} />
      {save === 'failed' && (
        <button type="button" className="fm-link" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>

    <div className="fm-segmented" role="group" aria-label="Mode">
      {VIEWS.map(([mode, label]) => (
        <button key={mode} type="button" aria-pressed={viewMode === mode} onClick={() => onViewModeChange(mode)}>
          {label}
        </button>
      ))}
    </div>

    <div className="fm-topbar-side is-end">
      <button type="button" className="fm-btn fm-icon" onClick={onUndo} disabled={!canUndo} title="Undo" aria-label="Undo">
        <Undo2 size={18} />
      </button>
      <button type="button" className="fm-btn fm-icon" onClick={onRedo} disabled={!canRedo} title="Redo" aria-label="Redo">
        <Redo2 size={18} />
      </button>
      <Menu label="More actions" items={menu} />
      <button type="button" className="fm-btn" onClick={onOpenSendTest}>
        Send test
      </button>
      <button type="button" className="fm-btn fm-primary" disabled={busy} onClick={onPublish}>
        Publish
      </button>
    </div>
  </header>
);
