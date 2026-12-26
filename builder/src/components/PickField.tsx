import { useEffect, useId, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Dialog } from './ui';

export interface PickOption {
  id: string;
  label: string;
  detail?: string;
}

/** A searchable list in a dialog. Results load on open and as you type. */
export function SearchDialog({
  title,
  placeholder,
  search,
  onPick,
  onClose,
}: {
  title: string;
  placeholder: string;
  search: (term: string) => Promise<PickOption[]>;
  onPick: (option: PickOption) => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<PickOption[] | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let active = true;
    setFound(null);
    setFailed('');
    const timer = window.setTimeout(() => {
      search(term.trim())
        .then((list) => active && setFound(list))
        .catch((e) => active && setFailed(e instanceof Error ? e.message : 'Salesforce could not search. Try again.'));
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // `search` is recreated on each render of the parent. Only the term starts a new search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);
  return (
    <Dialog title={title} onClose={onClose}>
      <label className="fm-search">
        <Search size={18} />
        <input
          autoFocus
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <div className="fm-found">
        {found?.map((o) => (
          <button key={o.id} type="button" className="fm-row-btn" onClick={() => onPick(o)}>
            <span>{o.label}</span>
            {o.detail && <small>{o.detail}</small>}
          </button>
        ))}
        {!found && !failed && <p role="status">Searching…</p>}
        {found?.length === 0 && <p role="status">Nothing found. Try another name.</p>}
        {failed && (
          <p role="alert" className="is-warning">
            {failed}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** Looks like a select, opens a search. */
export function PickField({
  label,
  value,
  empty,
  onPick,
  ...search
}: {
  label: string;
  value: string;
  empty: string;
  placeholder: string;
  search: (term: string) => Promise<PickOption[]>;
  onPick: (option: PickOption) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="fm-field">
      <span id={id}>{label}</span>
      <button type="button" className="fm-input fm-pick" aria-labelledby={`${id} ${id}v`} onClick={() => setOpen(true)}>
        <span id={`${id}v`} className={value ? '' : 'is-empty'}>
          {value || empty}
        </span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <SearchDialog
          title={empty}
          {...search}
          onClose={() => setOpen(false)}
          onPick={(option) => {
            setOpen(false);
            onPick(option);
          }}
        />
      )}
    </div>
  );
}
