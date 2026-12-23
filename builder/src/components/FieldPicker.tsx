import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { fieldLabel, suggestedFields } from '../data/fieldLabels';
import { useFields } from './TokenField';
import { usePopover } from './ui';

/** Likely fields one click away, every other field one search away. */
export function FieldPicker({ object, loading }: { object: string; loading: boolean }) {
  const { fields, target } = useFields();
  const { open, setOpen, wrap } = usePopover();
  const [query, setQuery] = useState('');
  const quick = useMemo(() => suggestedFields(fields), [fields]);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fields.filter((f) => !q || `${f.label} ${f.apiName}`.toLowerCase().includes(q)).slice(0, 80);
  }, [fields, query]);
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
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="fm-popover-list">
              {found.map((f) => (
                <button
                  key={f.mergeToken}
                  type="button"
                  className="fm-row-btn"
                  onClick={() => {
                    target.insert(f.mergeToken);
                    setOpen(false);
                    setQuery('');
                  }}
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
