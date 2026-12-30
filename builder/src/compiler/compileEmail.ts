import type {
  CalloutBlock,
  ColumnChildBlock,
  ColumnsBlock,
  EmailBlock,
  EmailDocument,
  EmailTheme,
  FooterBlock,
  HeaderBlock,
  HeadingBlock,
  ImageBlock,
  KeyValueBlock,
  Padding,
  TextBlock,
} from '../types/template';

export const FAIRMAILER_MAX_BODY_BYTES = 131_072;
/** FairMailer replaces this with the product rows of the record. */
export const ITEMS_MARK = '<!--line_items-->';
const SAMPLE_ITEMS = [
  ['Trail jacket', '1', '89.00'],
  ['Wool socks', '2', '40.00'],
];
/** The same table FairMailer writes, with example products. */
const SAMPLE_TABLE = `<table width="100%" cellspacing="0" cellpadding="9" style="width:100%;margin:0 0 18px;border-collapse:collapse;font-size:15px;text-align:left;color:#2b2f36"><tr style="border-bottom:1px solid #d5dae2;font-size:13px"><th style="padding-left:0">Item</th><th>Qty</th><th style="text-align:right;padding-right:0">Total</th></tr>${SAMPLE_ITEMS.map(
  ([name, qty, total]) =>
    `<tr style="border-bottom:1px solid #e1e5eb"><td style="padding-left:0">${name}</td><td>${qty}</td><td style="text-align:right;padding-right:0">${total}</td></tr>`,
).join('')}</table>`;
export const showItems = (html: string) => html.split(ITEMS_MARK).join(SAMPLE_TABLE);
export const showItemsText = (text: string) =>
  text.split(ITEMS_MARK).join(['Item | Qty | Total', ...SAMPLE_ITEMS.map((row) => row.join(' | '))].join('\n'));

const VAR_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function slugifyName(name: string): string {
  let out = '';
  let prevDash = true;
  for (const ch of name) {
    if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
      prevDash = false;
    } else if (!prevDash && out.length > 0) {
      out += '-';
      prevDash = true;
    }
    if (out.length >= 64) break;
  }
  return out.replace(/^-+|-+$/g, '');
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function extractVariables(...parts: string[]): string[] {
  const found = new Set<string>();
  for (const text of parts) {
    if (!text) continue;
    let i = 0;
    while (i + 3 < text.length) {
      if (text[i] === '{' && text[i + 1] === '{') {
        const triple = text[i + 2] === '{';
        const openLen = triple ? 3 : 2;
        const close = triple ? '}}}' : '}}';
        const endIdx = text.indexOf(close, i + openLen);
        if (endIdx !== -1) {
          const inner = text.slice(i + openLen, endIdx).trim();
          if (VAR_NAME_RE.test(inner)) {
            found.add(inner);
            i = endIdx + openLen;
            continue;
          }
        }
      }
      i += 1;
    }
  }
  return Array.from(found).sort();
}

export function applySampleValues(
  input: string,
  sampleValues: Record<string, string> | undefined,
  htmlEscape: boolean
): string {
  if (!sampleValues || Object.keys(sampleValues).length === 0) return input;
  let out = '';
  let i = 0;
  while (i < input.length) {
    if (i + 3 < input.length && input[i] === '{' && input[i + 1] === '{') {
      const triple = input[i + 2] === '{';
      const openLen = triple ? 3 : 2;
      const close = triple ? '}}}' : '}}';
      const endIdx = input.indexOf(close, i + openLen);
      if (endIdx !== -1) {
        const inner = input.slice(i + openLen, endIdx).trim();
        if (VAR_NAME_RE.test(inner) && Object.prototype.hasOwnProperty.call(sampleValues, inner)) {
          const raw = sampleValues[inner];
          if (raw !== undefined && raw !== '') {
            out += htmlEscape && !triple ? escapeHtml(raw) : raw;
            i = endIdx + openLen;
            continue;
          }
        }
      }
    }
    out += input[i];
    i += 1;
  }
  return out;
}

function padStyle(p: Padding): string {
  return `${p.top}px ${p.right}px ${p.bottom}px ${p.left}px`;
}

function safeHref(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '#';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('{{')
  ) {
    return trimmed.replace(/"/g, '&quot;');
  }
  return '#';
}

function formatRichInlineText(
  raw: string,
  brandColor: string,
  sampleValues?: Record<string, string>
): string {
  const withSamples = applySampleValues(raw, sampleValues, false);
  // Protect {{var}} and {{{var}}} tokens before escaping & formatting
  const tokens: string[] = [];
  const placeholderText = withSamples.replace(/\{\{\{?([A-Za-z0-9_.-]{1,64})\}?\}\}/g, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `__FMTOK_${idx}__`;
  });

  let html = escapeHtml(placeholderText);
  // [label](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    const restoredUrl = url.replace(/__FMTOK_(\d+)__/g, (_t, n: string) => tokens[Number(n)] ?? '');
    return `<a href="${safeHref(restoredUrl)}" style="color:${brandColor};text-decoration:underline;">${label}</a>`;
  });
  // **bold**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // *italic*
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  // Newlines
  html = html.replace(/\r?\n/g, '<br/>');

  // Restore tokens
  html = html.replace(/__FMTOK_(\d+)__/g, (_m, idx: string) => tokens[Number(idx)] ?? '');
  return html;
}

function escapePreservingVars(raw: string, sampleValues?: Record<string, string>): string {
  const withSamples = applySampleValues(raw, sampleValues, false);
  const tokens: string[] = [];
  const masked = withSamples.replace(/\{\{\{?([A-Za-z0-9_.-]{1,64})\}?\}\}/g, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `__FMTOK_${idx}__`;
  });
  return escapeHtml(masked).replace(/__FMTOK_(\d+)__/g, (_m, idx: string) => tokens[Number(idx)] ?? '');
}

function renderHeader(b: HeaderBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const logo = b.logoUrl.trim()
    ? `<img src="${safeHref(applySampleValues(b.logoUrl, sampleValues, false))}" alt="${escapePreservingVars(b.brandName, sampleValues)}" width="${b.logoWidth}" style="display:inline-block;border:0;outline:none;text-decoration:none;height:auto;max-width:100%;vertical-align:middle;" />`
    : `<span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:${b.textColor || theme.textColor};">${escapePreservingVars(b.brandName, sampleValues)}</span>`;

  const badge = b.badgeText.trim()
    ? `<div style="margin-top:6px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:${theme.brandColor}18;color:${theme.brandColor};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;">${escapePreservingVars(b.badgeText, sampleValues)}</span></div>`
    : '';

  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};">${logo}${badge}</td></tr>`;
}

function renderHeading(b: HeadingBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const sizes: Record<1 | 2 | 3, { size: number; lh: number }> = {
    1: { size: 26, lh: 34 },
    2: { size: 20, lh: 28 },
    3: { size: 16, lh: 24 },
  };
  const { size, lh } = sizes[b.level];
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};"><h${b.level} style="margin:0;font-size:${size}px;line-height:${lh}px;font-weight:700;letter-spacing:-0.02em;color:${b.color || theme.textColor};">${escapePreservingVars(b.text, sampleValues)}</h${b.level}></td></tr>`;
}

function renderText(b: TextBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const body = formatRichInlineText(b.text, theme.brandColor, sampleValues);
  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};font-size:${b.fontSize}px;line-height:${b.lineHeight};color:${b.color || theme.textColor};">${body}</td></tr>`;
}

function renderButton(b: EmailBlock & { type: 'button' }, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const url = safeHref(applySampleValues(b.url, sampleValues, false));
  const label = escapePreservingVars(b.label, sampleValues);
  const btnColor = b.buttonColor || theme.brandColor;
  const txtColor = b.textColor || '#ffffff';
  const radius = b.borderRadius;
  const widthAttr = b.fullWidth ? ' width="100%"' : '';
  const widthStyle = b.fullWidth ? 'width:100%;' : '';
  const arcSize = Math.min(50, Math.round((radius / 44) * 100));

  const buttonMarkup = `<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${url}" style="height:44px;v-text-anchor:middle;width:${b.fullWidth ? 520 : 220}px;" arcsize="${arcSize}%" stroke="f" fillcolor="${btnColor}">
  <w:anchorlock/>
  <center style="color:${txtColor};font-family:${theme.fontFamily};font-size:15px;font-weight:600;">${label}</center>
</v:roundrect>
<![endif]-->
<!--[if !mso]><!-->
<table role="presentation" cellpadding="0" cellspacing="0" border="0"${widthAttr} style="border-collapse:separate;${widthStyle}">
  <tr>
    <td align="center" bgcolor="${btnColor}" style="background-color:${btnColor};border-radius:${radius}px;">
      <a href="${url}" target="_blank" style="display:inline-block;${b.fullWidth ? 'width:100%;box-sizing:border-box;' : ''}padding:12px 24px;font-family:${theme.fontFamily};font-size:15px;font-weight:600;line-height:20px;color:${txtColor};text-decoration:none;border-radius:${radius}px;">${label}</a>
    </td>
  </tr>
</table>
<!--<![endif]-->`;

  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}">${buttonMarkup}</td></tr>`;
}

function renderImage(b: ImageBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const src = safeHref(applySampleValues(b.src, sampleValues, false));
  const alt = escapePreservingVars(b.alt, sampleValues);
  const img = `<img src="${src}" alt="${alt}" width="${b.width}" style="display:block;border:0;outline:none;text-decoration:none;width:${b.width}px;max-width:100%;height:auto;border-radius:${b.borderRadius}px;" />`;
  const inner = b.href.trim()
    ? `<a href="${safeHref(applySampleValues(b.href, sampleValues, false))}" target="_blank" style="text-decoration:none;">${img}</a>`
    : img;
  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};">${inner}</td></tr>`;
}

function renderKeyValue(b: KeyValueBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const titleRow = b.title.trim()
    ? `<tr><td colspan="2" style="padding:12px 16px;font-family:${theme.fontFamily};font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:${theme.mutedColor};border-bottom:1px solid ${b.borderColor};">${escapePreservingVars(b.title, sampleValues)}</td></tr>`
    : '';
  const rowsHtml = b.rows
    .map((row, idx) => {
      const borderTop = idx === 0 && !b.title.trim() ? '' : `border-top:1px solid ${b.borderColor};`;
      const weight = row.emphasize ? '700' : '500';
      const valueColor = row.emphasize ? theme.textColor : theme.textColor;
      const fontSize = row.emphasize ? '15px' : '14px';
      return `<tr>
        <td style="padding:10px 16px;${borderTop}font-family:${theme.fontFamily};font-size:13px;color:${theme.mutedColor};text-align:left;vertical-align:top;">${escapePreservingVars(row.label, sampleValues)}</td>
        <td style="padding:10px 16px;${borderTop}font-family:${theme.fontFamily};font-size:${fontSize};font-weight:${weight};color:${valueColor};text-align:right;vertical-align:top;">${escapePreservingVars(row.value, sampleValues)}</td>
      </tr>`;
    })
    .join('');

  return `<tr><td style="padding:${padStyle(b.padding)};${bg}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background-color:${b.surfaceColor};border:1px solid ${b.borderColor};border-radius:${Math.min(12, theme.borderRadius)}px;overflow:hidden;">
      ${titleRow}${rowsHtml}
    </table>
  </td></tr>`;
}

function renderCallout(b: CalloutBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const tones: Record<CalloutBlock['tone'], { bg: string; border: string; accent: string }> = {
    info: { bg: '#EFF6FF', border: '#BFDBFE', accent: '#1D4ED8' },
    success: { bg: '#ECFDF5', border: '#A7F3D0', accent: '#047857' },
    warning: { bg: '#FFFBEB', border: '#FDE68A', accent: '#B45309' },
    code: { bg: '#F8FAFC', border: '#CBD5E1', accent: '#0F172A' },
  };
  const palette = tones[b.tone];
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const titleHtml = b.title.trim()
    ? `<div style="font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${palette.accent};margin-bottom:6px;">${escapePreservingVars(b.title, sampleValues)}</div>`
    : '';
  const bodyHtml =
    b.tone === 'code'
      ? `<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.18em;color:${palette.accent};padding:6px 0;">${escapePreservingVars(b.body, sampleValues)}</div>`
      : `<div style="font-size:14px;line-height:1.55;color:${theme.textColor};">${formatRichInlineText(b.body, theme.brandColor, sampleValues)}</div>`;

  const leftBorder = b.tone === 'code' ? `border:1px solid ${palette.border};` : `border:1px solid ${palette.border};border-left:4px solid ${palette.accent};`;

  return `<tr><td style="padding:${padStyle(b.padding)};${bg}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${palette.bg};${leftBorder}border-radius:${Math.min(10, theme.borderRadius)}px;">
      <tr><td align="${b.align}" style="padding:16px 20px;font-family:${theme.fontFamily};">${titleHtml}${bodyHtml}</td></tr>
    </table>
  </td></tr>`;
}

function renderFooter(b: FooterBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const color = b.color || theme.mutedColor;
  const lines: string[] = [];
  if (b.companyName.trim()) {
    lines.push(`<strong style="color:${color};">${escapePreservingVars(b.companyName, sampleValues)}</strong>`);
  }
  if (b.address.trim()) {
    lines.push(escapePreservingVars(b.address, sampleValues));
  }
  if (b.note.trim()) {
    lines.push(formatRichInlineText(b.note, theme.brandColor, sampleValues));
  }
  if (b.linkLabel.trim() && b.linkUrl.trim()) {
    lines.push(
      `<a href="${safeHref(applySampleValues(b.linkUrl, sampleValues, false))}" style="color:${color};text-decoration:underline;">${escapePreservingVars(b.linkLabel, sampleValues)}</a>`
    );
  }
  return `<tr><td align="${b.align}" style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};font-size:12px;line-height:1.6;color:${color};">${lines.join('<br/>')}</td></tr>`;
}

function renderBlock(b: EmailBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  switch (b.type) {
    case 'header':
      return renderHeader(b, theme, sampleValues);
    case 'heading':
      return renderHeading(b, theme, sampleValues);
    case 'text':
      return renderText(b, theme, sampleValues);
    case 'button':
      return renderButton(b, theme, sampleValues);
    case 'image':
      return renderImage(b, theme, sampleValues);
    case 'keyValue':
      return renderKeyValue(b, theme, sampleValues);
    case 'callout':
      return renderCallout(b, theme, sampleValues);
    case 'divider': {
      const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
      return `<tr><td style="padding:${padStyle(b.padding)};${bg}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:${b.thickness}px solid ${b.color};font-size:1px;line-height:1px;">&nbsp;</td></tr></table></td></tr>`;
    }
    case 'spacer':
      return `<tr><td style="height:${b.height}px;font-size:1px;line-height:${b.height}px;">&nbsp;</td></tr>`;
    case 'items': {
      const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
      return `<tr><td style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};">${sampleValues ? SAMPLE_TABLE : ITEMS_MARK}</td></tr>`;
    }
    case 'html': {
      const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
      const rawHtml = applySampleValues(b.html, sampleValues, false);
      return `<tr><td style="padding:${padStyle(b.padding)};${bg}font-family:${theme.fontFamily};">${rawHtml}</td></tr>`;
    }
    case 'footer':
      return renderFooter(b, theme, sampleValues);
    case 'columns':
      return renderColumns(b, theme, sampleValues);
  }
}

function renderColumns(b: ColumnsBlock, theme: EmailTheme, sampleValues?: Record<string, string>): string {
  const ratioMap: Record<ColumnsBlock['ratio'], [number, number]> = {
    '50-50': [50, 50],
    '33-67': [33, 67],
    '67-33': [67, 33],
  };
  const [leftPct, rightPct] = ratioMap[b.ratio];
  const halfGap = Math.round(b.gap / 2);
  const bg = b.backgroundColor ? `background-color:${b.backgroundColor};` : '';
  const renderList = (list: ColumnChildBlock[]) =>
    list.map((child) => renderBlock(child, theme, sampleValues)).join('');

  return `<tr><td style="padding:${padStyle(b.padding)};${bg}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td class="fm-stack-col" width="${leftPct}%" valign="top" style="padding-right:${halfGap}px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${renderList(b.leftBlocks)}</table>
        </td>
        <td class="fm-stack-col" width="${rightPct}%" valign="top" style="padding-left:${halfGap}px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${renderList(b.rightBlocks)}</table>
        </td>
      </tr>
    </table>
  </td></tr>`;
}

export function compileEmailHtml(
  doc: EmailDocument,
  options?: { preheader?: string; sampleValues?: Record<string, string> }
): string {
  const { theme, blocks } = doc;
  const sampleValues = options?.sampleValues;
  const preheaderText = options?.preheader
    ? escapePreservingVars(options.preheader, sampleValues)
    : '';
  const preheaderMarkup = preheaderText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${preheaderText}&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>`
    : '';

  const rows = blocks.map((b) => renderBlock(b, theme, sampleValues)).join('\n');

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <title></title>
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: ${theme.backdropColor}; }
    @media only screen and (max-width: 620px) {
      .fm-container { width: 100% !important; border-radius: 0 !important; }
      .fm-stack-col { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; padding-bottom: 12px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${theme.backdropColor};font-family:${theme.fontFamily};">
  ${preheaderMarkup}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${theme.backdropColor};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" class="fm-container" width="${theme.contentWidth}" cellpadding="0" cellspacing="0" border="0" style="width:${theme.contentWidth}px;max-width:100%;background-color:${theme.canvasColor};border-radius:${theme.borderRadius}px;overflow:hidden;border:1px solid #e2e8f0;">
          ${rows}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function blockToText(b: EmailBlock, sampleValues?: Record<string, string>): string {
  const sub = (s: string) => applySampleValues(s, sampleValues, false).trim();
  switch (b.type) {
    case 'header':
      return [sub(b.brandName), sub(b.badgeText)].filter(Boolean).join(' — ');
    case 'heading': {
      const t = sub(b.text);
      return b.level === 1 ? `${t}\n${'='.repeat(Math.min(40, t.length))}` : t;
    }
    case 'text':
      return sub(b.text)
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2');
    case 'button':
      return `${sub(b.label)}: ${sub(b.url)}`;
    case 'image':
      return b.alt ? `[Image: ${sub(b.alt)}]` : '';
    case 'keyValue': {
      const lines: string[] = [];
      if (b.title.trim()) lines.push(sub(b.title).toUpperCase());
      for (const r of b.rows) {
        lines.push(`${sub(r.label)}: ${sub(r.value)}`);
      }
      return lines.join('\n');
    }
    case 'callout':
      return [sub(b.title), sub(b.body)].filter(Boolean).join('\n');
    case 'divider':
      return '----------------------------------------';
    case 'spacer':
      return '';
    case 'items':
      return sampleValues ? showItemsText(ITEMS_MARK) : ITEMS_MARK;
    case 'html':
      return sub(b.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    case 'footer':
      return [
        sub(b.companyName),
        sub(b.address),
        sub(b.note),
        b.linkLabel && b.linkUrl ? `${sub(b.linkLabel)}: ${sub(b.linkUrl)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    case 'columns':
      return [
        ...b.leftBlocks.map((c) => blockToText(c, sampleValues)),
        ...b.rightBlocks.map((c) => blockToText(c, sampleValues)),
      ]
        .filter(Boolean)
        .join('\n\n');
  }
}

export function compileEmailText(
  doc: EmailDocument,
  sampleValues?: Record<string, string>
): string {
  return doc.blocks
    .map((b) => blockToText(b, sampleValues))
    .filter((chunk) => chunk.trim().length > 0)
    .join('\n\n');
}
