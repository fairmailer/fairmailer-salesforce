import type { EmailBlock, TextAlign } from '../types/template';
import { createBlock } from './starters';

const BLOCKS =
  'p,div,table,h1,h2,h3,h4,h5,h6,ul,ol,hr,img,blockquote,center,section,article,header,footer,main,pre,small,code'.split(',');
const tidy = (text: string) => text.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/ {2,}/g, ' ').trim();

function hex(color: string): string {
  const probe = document.createElement('i');
  probe.style.color = color;
  const rgb = probe.style.color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return rgb ? '#' + rgb.slice(1).map((c) => Number(c).toString(16).padStart(2, '0')).join('') : '';
}

/** Turns the usual parts of an email into blocks. Tables with several columns stay as HTML, so nothing is lost. */
export function htmlToBlocks(source: string, brandColor: string): EmailBlock[] {
  const body = new DOMParser().parseFromString(source, 'text/html').body;
  const out: EmailBlock[] = [];
  let buffer = '';

  const alignOf = (node: Element | null): TextAlign => {
    for (let el = node; el; el = el.parentElement) {
      const align = (el as HTMLElement).style?.textAlign || el.getAttribute('align') || '';
      if (align === 'left' || align === 'center' || align === 'right') return align;
    }
    return 'left';
  };
  const push = (type: EmailBlock['type'], data: object, node: Element | null) => {
    const block = createBlock(type, brandColor);
    out.push({ ...block, ...('align' in block ? { align: alignOf(node) } : {}), ...data } as EmailBlock);
  };
  const flush = (node: Element | null) => {
    const text = tidy(buffer);
    buffer = '';
    if (text) push('text', { text }, node);
  };
  const words = (node: Node): string => {
    let text = '';
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) text += (child as Text).data.replace(/\s+/g, ' ');
      if (!(child instanceof Element) || /^(style|script|title|svg)$/.test(child.localName)) return;
      if (child.localName === 'br') {
        text += '\n';
        return;
      }
      const inner = words(child);
      const href = child.localName === 'a' && child.getAttribute('href');
      if (!inner.trim()) text += inner;
      else if (href) text += `[${inner.trim().replace(/\*\*/g, '')}](${href.trim()})`;
      else if (/^(b|strong)$/.test(child.localName) || Number((child as HTMLElement).style?.fontWeight) >= 600)
        text += inner.replace(/\*\*/g, '').replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1**$2**$3');
      else text += inner;
    });
    return text;
  };
  const fillOf = (node: Element | null) => {
    const color = (node as HTMLElement | null)?.style?.backgroundColor || node?.getAttribute('bgcolor') || '';
    return /^(transparent|white|#fff(fff)?|rgb\(255, 255, 255\))$/i.test(color) ? '' : color;
  };
  const isButton = (a: Element) => {
    const text = a.textContent?.trim();
    const cell = a.parentElement;
    return Boolean(
      text &&
        !a.querySelector('img') &&
        (fillOf(a) || /\b(btn|button)\b/i.test(a.className) || (cell?.localName === 'td' && fillOf(cell) && cell.textContent?.trim() === text)),
    );
  };
  const hasBlocks = (node: Element) =>
    Boolean(node.querySelector(BLOCKS.join(','))) || [...node.querySelectorAll('a')].some(isButton);

  const visit = (node: Node, url = '') => {
    if (node.nodeType === Node.TEXT_NODE) buffer += (node as Text).data.replace(/\s+/g, ' ');
    if (!(node instanceof HTMLElement) || /^(style|script|title|meta|link)$/.test(node.localName)) return;
    if (node.style.display === 'none') return;
    const tag = node.localName;
    const parent = node.parentElement;
    const size = parseFloat(node.style.fontSize) || 0;
    if (tag === 'br') buffer += '\n';
    else if (/^h[1-6]$/.test(tag)) {
      flush(parent);
      const text = tidy(words(node)).replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n/g, ' ');
      if (text) push('heading', { text, level: size ? (size >= 24 ? 1 : size >= 18 ? 2 : 3) : tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3 }, node);
    } else if (tag === 'img') {
      flush(parent);
      const [w, h] = ['width', 'height'].map((side) => parseInt(node.getAttribute(side) || '', 10));
      const src = node.getAttribute('src') || '';
      // One-pixel pictures only track opens.
      if (!(w <= 2 || h <= 2) && /^(https?:|\{\{)/i.test(src))
        push('image', { src, alt: node.getAttribute('alt') || '', href: url, borderRadius: 0, width: Math.min(536, w > 2 ? w : 536) }, node);
    } else if (tag === 'hr') {
      flush(parent);
      push('divider', {}, node);
    } else if (tag === 'a' && isButton(node)) {
      flush(parent);
      const color = hex(fillOf(node) || fillOf(parent));
      push(
        'button',
        {
          label: (node.textContent || '').replace(/\s+/g, ' ').trim(),
          url: (node.getAttribute('href') || '').trim(),
          ...(color && { buttonColor: color }),
          ...(hex(node.style.color) && { textColor: hex(node.style.color) }),
        },
        node,
      );
    } else if (tag === 'a' && node.querySelector('img')) {
      [...node.childNodes].forEach((child) => visit(child, node.getAttribute('href') || ''));
    } else if (tag === 'ul' || tag === 'ol') {
      flush(parent);
      const lines = [...node.children].map((li, i) => (tag === 'ol' ? `${i + 1}. ` : '• ') + tidy(words(li)));
      if (lines.length) push('text', { text: lines.join('\n') }, node);
    } else if (
      node instanceof HTMLTableElement &&
      [...node.rows].some((row) => [...row.cells].filter((c) => c.textContent?.trim() || c.querySelector('img')).length > 1)
    ) {
      flush(parent);
      push('html', { html: node.outerHTML }, node);
    } else if (!hasBlocks(node)) {
      if (/^(p|div|td|th|blockquote|center|section|small|pre|footer)$/.test(tag)) {
        flush(parent);
        const text = tidy(words(node));
        if (text) push('text', { text, ...(size >= 12 && size <= 20 && { fontSize: Math.round(size) }) }, node);
      } else {
        const holder = document.createElement('div');
        holder.append(node.cloneNode(true));
        buffer += words(holder);
      }
    } else {
      const block = BLOCKS.includes(tag);
      if (block) flush(parent);
      [...node.childNodes].forEach((child) => visit(child, url));
      if (block) flush(node);
    }
  };
  [...body.childNodes].forEach((child) => visit(child));
  flush(body);
  return out;
}
