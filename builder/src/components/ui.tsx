import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, MoreHorizontal, X } from 'lucide-react';
import { applySampleValues, extractVariables, showItems } from '../compiler/compileEmail';
import { exampleValues } from '../data/fieldLabels';
import type { SyncStatus } from '../types/template';

/** Closes on outside press or Escape, and hands focus back to the trigger. */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const press = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      wrap.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return { open, setOpen, wrap };
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** Shows three dots, or `text` when the menu needs a visible name. */
export function Menu({ label, items, up, text }: { label: string; items: MenuItem[]; up?: boolean; text?: string }) {
  const { open, setOpen, wrap } = usePopover();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };
  return (
    <div className="fm-menu" ref={wrap}>
      <button
        type="button"
        className={`fm-btn ${text ? '' : 'fm-icon'}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {text ? (
          <>
            {text}
            <ChevronDown size={16} />
          </>
        ) : (
          <MoreHorizontal size={18} />
        )}
      </button>
      {open && (
        <div className={`fm-menu-list ${up ? 'is-up' : ''}`} role="menu" ref={list} onKeyDown={move}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={item.danger ? 'is-danger' : ''}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Dialog({
  title,
  onClose,
  busy,
  wide,
  steps,
  footer,
  children,
}: {
  title: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  steps?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = React.useId();
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`fm-dialog ${wide ? 'is-wide' : ''}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="fm-dialog-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="fm-btn fm-icon" aria-label="Close" disabled={busy} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {steps}
      <div className="fm-dialog-body">{children}</div>
      {footer && <div className="fm-dialog-foot">{footer}</div>}
    </dialog>
  );
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const t = window.setTimeout(() => setState('idle'), 1800);
    return () => window.clearTimeout(t);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState('done');
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className="fm-btn" onClick={() => void copy()}>
      {state === 'done' ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Select it to copy' : label}</span>
    </button>
  );
}

export interface Confirmation {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
  onConfirm: () => void;
}

export function ConfirmDialog({ ask, onClose }: { ask: Confirmation; onClose: () => void }) {
  return (
    <Dialog
      title={ask.title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="fm-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`fm-btn ${ask.danger ? 'fm-danger' : 'fm-primary'}`}
            onClick={() => {
              onClose();
              ask.onConfirm();
            }}
          >
            {ask.action}
          </button>
        </>
      }
    >
      <p>{ask.body}</p>
    </Dialog>
  );
}

const STATUS: Record<SyncStatus, string> = { Synced: 'Live', Local: 'Draft', Error: 'Publish failed' };
export const statusLabel = (s: SyncStatus) => STATUS[s];

/** `released` and `hasDraft` tell a first draft from edits that wait beside an email already in use. */
export function Status({
  status,
  released,
  hasDraft,
  save,
}: {
  status: SyncStatus;
  released?: boolean;
  hasDraft?: boolean;
  save?: SaveState;
}) {
  const base = status === 'Local' && released ? 'Salesforce only' : STATUS[status];
  const text =
    save === 'saving' ? 'Saving…' : save === 'failed' ? 'Could not save' : hasDraft && released ? `${base}, edited` : base;
  const kind = save === 'failed' || status === 'Error' ? 'error' : status === 'Synced' && !hasDraft ? 'synced' : 'draft';
  return (
    <span className={`fm-status is-${kind}`} role={save ? 'status' : undefined}>
      <i />
      {text}
    </span>
  );
}
export type SaveState = 'saved' | 'saving' | 'failed';

/** The real email, scaled down. Sandboxed, inert and filled with example values. */
export function EmailThumb({ html, title, lazy }: { html: string; title: string; lazy?: boolean }) {
  const doc = useMemo(() => {
    const filled = applySampleValues(showItems(html), exampleValues(extractVariables(html)), true);
    const reset =
      '<style>html{overflow:hidden}body,body>table{background:#fff!important}' +
      'body>table>tbody>tr>td{padding:0!important}.fm-container{border:0!important}</style>';
    return filled.includes('</head>') ? filled.replace('</head>', reset + '</head>') : reset + filled;
  }, [html]);
  return (
    <div className="fm-thumb" aria-hidden="true">
      <div className="fm-thumb-sheet">
        {html ? (
          <iframe title={title} sandbox="" srcDoc={doc} loading={lazy ? 'lazy' : 'eager'} tabIndex={-1} />
        ) : (
          <p>No preview yet</p>
        )}
      </div>
    </div>
  );
}
