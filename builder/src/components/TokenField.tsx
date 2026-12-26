import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Bold, Italic, Link2 } from 'lucide-react';
import { TOKEN_RE, fieldLabel, splitTokens } from '../data/fieldLabels';
import type { MergeFieldOption } from '../types/template';

interface Writer {
  insert: (text: string) => void;
  wrap: (before: string, after: string, placeholder: string) => void;
  focused: () => boolean;
}

/** Remembers which text the next Salesforce field goes into: the last one focused, else the panel's main one. */
class InsertTarget {
  active: Writer | null = null;
  fallback: Writer | null = null;
  insert(token: string) {
    (this.active ?? this.fallback)?.insert(token);
  }
}
const FieldContext = createContext<{ fields: MergeFieldOption[]; target: InsertTarget }>({
  fields: [],
  target: new InsertTarget(),
});
export const useFields = () => useContext(FieldContext);

export function FieldProvider({ fields, children }: { fields: MergeFieldOption[]; children: React.ReactNode }) {
  const target = useRef<InsertTarget>();
  target.current ??= new InsertTarget();
  const value = useMemo(() => ({ fields, target: target.current! }), [fields]);
  return <FieldContext.Provider value={value}>{children}</FieldContext.Provider>;
}

function chip(token: string, path: string, fields: MergeFieldOption[]) {
  const el = document.createElement('span');
  el.className = 'fm-token';
  el.contentEditable = 'false';
  el.dataset.token = token;
  el.title = path;
  el.textContent = fieldLabel(path, fields);
  return el;
}

function paint(root: HTMLElement, value: string, fields: MergeFieldOption[]) {
  const nodes: Node[] = splitTokens(value).map((p) =>
    p.path !== undefined ? chip(p.text, p.path, fields) : document.createTextNode(p.text),
  );
  // Without a trailing break the caret cannot sit after a chip or on a new last line.
  const end = document.createElement('br');
  end.dataset.end = '';
  root.replaceChildren(...nodes, end);
}

function read(root: Node): string {
  let out = '';
  root.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += (n as Text).data;
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += n.dataset.token;
      else if (n.tagName === 'BR') out += n.dataset.end === undefined ? '\n' : '';
      else out += (/^(DIV|P)$/.test(n.tagName) && out ? '\n' : '') + read(n);
    }
  });
  return out;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  label: string;
  labelledBy?: string;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  /** Where fields go until the person focuses a text themselves. */
  primary?: boolean;
  /** Shows buttons for bold, italic and links. */
  rich?: boolean;
  code?: boolean;
  onDone?: () => void;
}

/** A text input that shows {{Order.OrderNumber}} as "Order number" while storing the real token. */
export function TokenField({
  value,
  onChange,
  label,
  labelledBy,
  multiline,
  placeholder,
  className = 'fm-input',
  style,
  autoFocus,
  primary,
  rich,
  code,
  onDone,
}: Props) {
  const { fields, target } = useFields();
  const root = useRef<HTMLDivElement>(null);
  const caret = useRef<Range | null>(null);
  const latest = useRef({ onChange, fields });
  latest.current = { onChange, fields };

  const emit = () => latest.current.onChange(read(root.current!));
  const remember = () => {
    const sel = window.getSelection();
    if (sel?.rangeCount && root.current?.contains(sel.anchorNode)) caret.current = sel.getRangeAt(0).cloneRange();
  };
  const caretToEnd = () => {
    const r = document.createRange();
    r.selectNodeContents(root.current!);
    const last = root.current!.lastChild;
    if (last instanceof HTMLElement && last.dataset.end !== undefined) r.setEndBefore(last);
    r.collapse(false);
    return r;
  };
  const select = (r: Range) => {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    caret.current = r.cloneRange();
  };
  /** Replaces the selection (or adds at the end) and leaves the caret after the new text. */
  const write = (text: string) => {
    const el = root.current!;
    const r = caret.current && el.contains(caret.current.startContainer) ? caret.current : caretToEnd();
    const box = document.createDocumentFragment();
    splitTokens(text).forEach((p) =>
      box.append(
        p.path !== undefined ? chip(p.text, p.path, latest.current.fields) : document.createTextNode(p.text),
      ),
    );
    const last = box.lastChild;
    if (!last) return;
    r.deleteContents();
    r.insertNode(box);
    r.setStartAfter(last);
    r.collapse(true);
    el.focus();
    select(r);
    emit();
  };
  const actions = useRef({ write, caretToEnd });
  actions.current = { write, caretToEnd };

  const writer = useRef<Writer>();
  writer.current ??= {
    insert: (text) => root.current && actions.current.write(text),
    wrap: (before, after, placeholder) => {
      if (!root.current) return;
      const r = caret.current;
      const picked = r && root.current.contains(r.startContainer) ? read(r.cloneContents()) : '';
      actions.current.write(before + (picked || placeholder) + after);
    },
    focused: () => document.activeElement === root.current,
  };

  useLayoutEffect(() => {
    const el = root.current!;
    if (read(el) !== value || !el.lastChild) {
      paint(el, value, fields);
      caret.current = null;
    }
  }, [value, fields]);

  useEffect(() => {
    const el = root.current!;
    if (document.activeElement !== el) paint(el, read(el), fields);
  }, [fields]);

  useEffect(() => {
    const me = writer.current!;
    if (primary) {
      target.fallback = me;
      // A new panel opened: a text left behind elsewhere must not catch the next field.
      if (!target.active?.focused()) target.active = null;
    }
    return () => {
      if (target.fallback === me) target.fallback = null;
    };
  }, [primary, target]);

  useEffect(() => {
    const me = writer.current!;
    if (autoFocus) {
      root.current!.focus();
      target.active = me;
      select(actions.current.caretToEnd());
    }
    return () => {
      if (target.active === me) target.active = null;
    };
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const box = (
    <div
      ref={root}
      className={`fm-token-field ${className} ${code ? 'is-code' : ''}`}
      style={style}
      role="textbox"
      tabIndex={0}
      contentEditable
      suppressContentEditableWarning
      spellCheck={!code}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-multiline={multiline || undefined}
      data-placeholder={value ? undefined : placeholder}
      onFocus={() => {
        target.active = writer.current!;
      }}
      onInput={() => {
        remember();
        emit();
      }}
      onKeyUp={remember}
      onMouseUp={remember}
      onBlur={() => {
        const el = root.current!;
        const typedToken = [...el.childNodes].some((n) => n.nodeType === 3 && (n as Text).data.search(TOKEN_RE) >= 0);
        if (typedToken) {
          paint(el, read(el), fields);
          caret.current = null;
        }
        onDone?.();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' && onDone) {
          e.preventDefault();
          root.current!.blur();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (multiline) {
            remember();
            write('\n');
          } else if (onDone) root.current!.blur();
        }
      }}
      onDrop={(e) => e.preventDefault()}
      onPaste={(e) => {
        e.preventDefault();
        const raw = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
        const text = multiline ? raw : raw.replace(/\s*\n\s*/g, ' ');
        if (!text) return;
        remember();
        write(text);
      }}
      onCopy={(e) => {
        const sel = window.getSelection();
        if (!sel?.rangeCount) return;
        const box = document.createElement('div');
        box.append(sel.getRangeAt(0).cloneContents());
        e.preventDefault();
        e.clipboardData.setData('text/plain', read(box));
      }}
    />
  );
  if (!rich) return box;
  const format = (Icon: typeof Bold, title: string, before: string, after: string, placeholder: string) => (
    <button
      type="button"
      className="fm-btn fm-icon is-small"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => writer.current!.wrap(before, after, placeholder)}
    >
      <Icon size={15} />
    </button>
  );
  return (
    <div className="fm-rich">
      {box}
      <div className="fm-rich-bar">
        {format(Bold, 'Bold', '**', '**', 'bold text')}
        {format(Italic, 'Italic', '*', '*', 'italic text')}
        {format(Link2, 'Link', '[', '](https://example.com)', 'link text')}
      </div>
    </div>
  );
}

export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'link'; label: string; url: string };

export function parseInlineLine(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let last = 0;
  for (const m of line.matchAll(/\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*\n]+)\*/g)) {
    if (m.index > last) tokens.push({ kind: 'text', text: line.slice(last, m.index) });
    if (m[1]) tokens.push({ kind: 'link', label: m[1], url: m[2] });
    else if (m[3]) tokens.push({ kind: 'bold', text: m[3] });
    else tokens.push({ kind: 'italic', text: m[4] });
    last = m.index + m[0].length;
  }
  if (last < line.length) tokens.push({ kind: 'text', text: line.slice(last) });
  return tokens;
}

/** Read-only text with the same chips. `rich` also shows **bold**, *italic* and [links](url). */
export function TokenText({ value, rich, linkColor }: { value: string; rich?: boolean; linkColor?: string }) {
  const { fields } = useFields();
  const plain = (s: string) =>
    splitTokens(s).map((p, i) =>
      p.path !== undefined ? (
        <span key={i} className="fm-token" title={p.path}>
          {fieldLabel(p.path, fields)}
        </span>
      ) : (
        <React.Fragment key={i}>{p.text}</React.Fragment>
      ),
    );
  if (!rich) return <>{plain(value)}</>;
  return (
    <>
      {parseInlineLine(value).map((t, i) => {
        if (t.kind === 'link')
          return (
            <span key={i} title={t.url} style={{ color: linkColor, textDecoration: 'underline' }}>
              {plain(t.label)}
            </span>
          );
        if (t.kind === 'bold') return <strong key={i}>{plain(t.text)}</strong>;
        if (t.kind === 'italic') return <em key={i}>{plain(t.text)}</em>;
        return <React.Fragment key={i}>{plain(t.text)}</React.Fragment>;
      })}
    </>
  );
}
