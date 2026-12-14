import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Search } from 'lucide-react';
import type { MergeFieldOption } from '../types/template';

interface MergeFieldPopoverProps {
  fields: MergeFieldOption[];
  onInsert: (token: string) => void;
  title?: string;
}

export const MergeFieldPopover: React.FC<MergeFieldPopoverProps> = ({
  fields,
  onInsert,
  title = 'Insert merge field',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return fields.slice(0, 24);
    return fields
      .filter(
        (f) =>
          f.label.toLowerCase().includes(q) ||
          f.apiName.toLowerCase().includes(q) ||
          f.mergeToken.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [fields, query]);

  return (
    <div className="fm-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className="fm-icon-chip"
        title={title}
        aria-label={title}
        onClick={() => setOpen((o) => !o)}
      >
        <Braces size={13} />
      </button>
      {open && (
        <div className="fm-popover">
          <div className="fm-popover-search">
            <Search size={13} />
            <input
              type="text"
              placeholder="Search fields..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>
          <div className="fm-popover-list">
            {filtered.length === 0 ? (
              <div className="fm-popover-empty">No matching fields</div>
            ) : (
              filtered.map((f) => (
                <button
                  key={f.mergeToken}
                  type="button"
                  className="fm-popover-item"
                  onClick={() => {
                    onInsert(f.mergeToken);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <span className="fm-popover-item-label">{f.label}</span>
                  <code className="fm-popover-item-token">{f.mergeToken}</code>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
