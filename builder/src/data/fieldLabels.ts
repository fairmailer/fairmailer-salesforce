import type { MergeFieldOption } from '../types/template';

/** Same name rule the compiler uses, so a chip never hides text that would be sent literally. */
export const TOKEN_RE = /\{\{\{?([A-Za-z0-9_.-]{1,64})\}?\}\}/g;

export type Piece = { text: string; path?: undefined } | { text: string; path: string };

export function splitTokens(value: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of value.matchAll(TOKEN_RE)) {
    if (m.index > last) out.push({ text: value.slice(last, m.index) });
    out.push({ text: m[0], path: m[1] });
    last = m.index + m[0].length;
  }
  if (last < value.length) out.push({ text: value.slice(last) });
  return out;
}

/** Billing_Email__c -> "billing email", npsp__Primary_Contact__r.Email -> "primary contact email" */
export function humanize(name: string): string {
  return name
    .split('.')
    .map((part) => part.replace(/^[a-z][a-z0-9]*__(?=\w+__[cr]$)/i, '').replace(/__[cr]$/i, ''))
    .join(' ')
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .split(/\s+/)
    .map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Salesforce labels are Title Case in English. Labels an admin wrote differently stay as they are. */
function sentenceCase(label: string): string {
  const parts = label.trim().split(/\s+/);
  if (!parts.every((w) => /^[A-Z][a-z]*$/.test(w) || /^[A-Z]{2,}$/.test(w))) return label.trim();
  return parts.map((w, i) => (i === 0 || /^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');
}

const NEEDS_PARENT = /^(name|email|phone|title|id|status|type|number|description)$/;

const lastPart = (path: string) => path.slice(path.lastIndexOf('.') + 1);
const nameCounts = new WeakMap<MergeFieldOption[], Map<string, number>>();
/** Lead has one first name, but its owner, manager and creator have one too. */
function isShared(name: string, fields: MergeFieldOption[]): boolean {
  let counts = nameCounts.get(fields);
  if (!counts) {
    counts = new Map();
    for (const f of fields) counts.set(lastPart(f.apiName), (counts.get(lastPart(f.apiName)) || 0) + 1);
    nameCounts.set(fields, counts);
  }
  return (counts.get(name) || 0) > 1;
}

export function fieldLabel(path: string, fields: MergeFieldOption[] = []): string {
  const parts = path.split('.');
  const last = humanize(parts[parts.length - 1]);
  if (parts.length > 2 && (NEEDS_PARENT.test(last) || isShared(parts[parts.length - 1], fields))) {
    return capital(`${humanize(parts[parts.length - 2])} ${last}`);
  }
  const known = fields.find((f) => f.mergeToken === `{{${path}}}`);
  if (known) return sentenceCase(known.label.split('>').pop() || known.label);
  if (parts.length === 2 && NEEDS_PARENT.test(last)) return capital(`${humanize(parts[0])} ${last}`);
  return capital(last);
}

/** Salesforce keeps these for itself. Nobody writes them in an email. */
const SYSTEM = /^(Created|Converted|EmailBounced|Last(Activity|Modified|Viewed|Referenced|Transfer|CURequest|CUUpdate)|SystemModstamp|FirstCall|FirstEmail)/;
const RANK = [/FirstName$/, /(Order|Case|Quote|Contract|Invoice|Document)_?Number(__c)?$/, /(Amount|Total)(__c)?$/i, /^LastName$/, /^Company$/, /Date/, /Account\.Name$/, /(^|\.)Name$/, /Status/, /Subject/, /^Email$/];
export function suggestedFields(fields: MergeFieldOption[], max = 6): MergeFieldOption[] {
  const rank = (f: MergeFieldOption) => {
    if (SYSTEM.test(lastPart(f.apiName))) return RANK.length + 1;
    const i = RANK.findIndex((re) => re.test(f.apiName));
    return i < 0 ? RANK.length : i;
  };
  const depth = (f: MergeFieldOption) => f.apiName.split('.').length;
  const seen = new Set<string>();
  // The record's own field wins over the same field on a related record.
  return [...fields]
    .sort((a, b) => rank(a) - rank(b) || depth(a) - depth(b))
    .filter((f) => !seen.has(lastPart(f.apiName)) && seen.add(lastPart(f.apiName)))
    .slice(0, max);
}

const EXAMPLES: Record<string, string> = {
  firstname: 'Sarah',
  lastname: 'Lane',
  email: 'sarah@northwind.example',
  phone: '(415) 555-0142',
  ordernumber: '1042',
  casenumber: '3318',
  quotenumber: 'Q-0219',
  contractnumber: '0087',
  invoice_number: '2087',
  amount_paid: '$480.00',
  subject: 'Replacement part',
  status: 'In progress',
  priority: 'High',
  app_name: 'Acme',
  event_time: '6:30 PM',
  event_place: 'The Glasshouse, 12 Harbor Street',
  code: '481206',
  grandtotal: '$4,250.00',
  org_ein: 'XX-XXXXXXX',
  job_title: 'Java Developer',
  update_note: 'Our team has replied and is waiting for your answer.',
};

/** Deadlines in an example should not be in the past. */
const soon = () =>
  new Date(Date.now() + 21 * 86400000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Example values for previews. Unknown variables are left out, so they stay visible as missing. */
export function exampleValues(paths: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const path of paths) {
    const parts = path.split('.');
    const last = parts[parts.length - 1];
    const key = last.replace(/__c$/i, '').toLowerCase();
    const parent = (parts[parts.length - 2] || '').toLowerCase();
    if (EXAMPLES[key]) out[path] = EXAMPLES[key];
    else if (key === 'name') out[path] = /account|invoice/.test(parent) ? (parent.startsWith('invoice') ? 'INV-2087' : 'Northwind') : 'Sarah Lane';
    else if (/^(expir|end|due|renew)/.test(key) && /date$/.test(key)) out[path] = soon();
    else if (/date$/.test(key) || key === 'start') out[path] = 'Dec 24, 2026';
    else if (/(amount|total)$/.test(key)) out[path] = '129.00';
    else if (/_?url$/.test(key)) out[path] = 'https://example.com';
  }
  return out;
}
