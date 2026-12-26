import type React from 'react';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { fieldLabel, suggestedFields } from '../data/fieldLabels';
import { searchMergeFields } from '../data/searchMergeFields';
import { useFields } from './TokenField';
import { usePopover } from './ui';

/** Likely fields one click away, every other field one search away. */
export function FieldPicker({ object, loading }: { object: string; loading: boolean }) {
  const { fields, target } = useFields();
  const { open, setOpen, wrap } = usePopover();
  const [query, setQuery] = useState('');
  const quick = useMemo(() => suggestedFields(fields), [fields]);
  const [active, setActive] = useState(0);
  const found = useMemo(() => searchMergeFields(fields, query).slice(0, 80), [fields, query]);
  const pick = (token: string) => {
    target.insert(token);
    setOpen(false);
    setQuery('');
    setActive(0);
  };
  const steer = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && found[active]) {
      e.preventDefault();
      pick(found[active].mergeToken);
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = Math.max(0, Math.min(found.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
    setActive(next);
    wrap.current?.querySelectorAll('.fm-row-btn')[next]?.scrollIntoView({ block: 'nearest' });
  };
  const path = (token: string) => token.replace(/[{}]/g, '');

  if (!object)
    return <p className="fm-note">Choose a Salesforce object in the email settings to insert its fields.</p>;
  if (loading) return <p className="fm-note">Loading fields…</p>;
  if (!fields.length) return <p className="fm-note">No fields available on {object}. Check your access.</p>;
  return (
    <div className="fm-field">
      <span>Insert a Salesforce field</span>
      <div className="fm-chips" ref={wrap}>
        {quick.map((f) => (
          <button
            key={f.mergeToken}
            type="button"
            className="fm-chip"
            title={path(f.mergeToken)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => target.insert(f.mergeToken)}
          >
            {fieldLabel(path(f.mergeToken), fields)}
          </button>
        ))}
        {fields.length > quick.length && (
          <button
            type="button"
            className="fm-link"
            aria-expanded={open}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen(!open)}
          >
            All fields
          </button>
        )}
        {open && (
          <div className="fm-popover">
            <label className="fm-search">
              <Search size={15} />
              <input
                autoFocus
                type="search"
                aria-label={`Search ${object} fields`}
                placeholder={`Search ${object} fields`}
                value={query}
                onKeyDown={steer}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
              />
            </label>
            <div className="fm-popover-list">
              {found.map((f, i) => (
                <button
                  key={f.mergeToken}
                  type="button"
                  className={`fm-row-btn ${i === active ? 'is-active' : ''}`}
                  onClick={() => pick(f.mergeToken)}
                >
                  <span>{fieldLabel(path(f.mergeToken), fields)}</span>
                  <small>{f.apiName}</small>
                </button>
              ))}
              {!found.length && <p className="fm-note">No fields match.</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
