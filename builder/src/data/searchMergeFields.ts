import type { MergeFieldOption } from '../types/template';

export function searchMergeFields(fields: MergeFieldOption[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return fields;

  // The object prefix (e.g. Contact) is common to every token. Only search
  // the full token for explicit paths or pasted template expressions.
  const qualified = /[.{}]/.test(q);
  const words = q.split(/\s+/);
  const exact: MergeFieldOption[] = [];
  const matches: MergeFieldOption[] = [];
  for (const field of fields) {
    const label = field.label.toLowerCase();
    const path = field.apiName.toLowerCase();
    const token = field.mergeToken.toLowerCase();
    if (label === q || path === q || token === q || token === '{{' + q + '}}') {
      exact.push(field);
    } else if (words.every(word =>
      label.includes(word) || path.includes(word) || (qualified && token.includes(word))
    )) {
      matches.push(field);
    }
  }
  return exact.concat(matches);
}
