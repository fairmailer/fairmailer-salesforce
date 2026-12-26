import type { Recipe } from './automations';
import type { ConnectionInfo, MergeFieldOption } from '../types/template';

export function preflight(
  recipe: Recipe,
  fields: MergeFieldOption[],
  sender: string,
  connection: ConnectionInfo | null,
) {
  const errors: string[] = [];
  const types = new Map(fields.map((f) => [f.apiName, f.type.toUpperCase()]));
  const check = (field: string, allowed?: string[]) => {
    const type = types.get(field);
    if (!type) errors.push(`Check read access and API name for ${recipe.object}.${field}.`);
    else if (allowed && !allowed.includes(type)) errors.push(`${field} must be ${allowed.join(' or ')}.`);
  };
  if (!fields.length) errors.push('Object unavailable. Check its API name and read permissions.');
  else {
    if (
      !(recipe.object === 'Event' && recipe.recipient === 'Who.Email') &&
      !(recipe.object === 'Opportunity' && recipe.recipient === 'PrimaryContact.Email')
    )
      check(recipe.recipient, ['EMAIL']);
    if (recipe.object === 'Case' && recipe.recipient === 'Contact.Email') check('SuppliedEmail', ['EMAIL']);
    if (['Contact', 'Lead'].includes(recipe.object) && recipe.recipient === 'Email')
      check('HasOptedOutOfEmail', ['BOOLEAN']);
    if (recipe.timing !== 'create') check(recipe.field);
    if (recipe.timing === 'scheduled') check(recipe.dateField, ['DATE', 'DATETIME']);
    for (const token of (recipe.subject + ' ' + recipe.body).matchAll(/[{]{2,3}\s*([\w.]+)\s*[}]{2,3}/g)) {
      if (!token[1].startsWith(recipe.object + '.')) errors.push('Review merge field ' + token[1] + '.');
      else check(token[1].slice(recipe.object.length + 1));
    }
  }
  if (!connection?.connected || connection.needsManageScope)
    errors.push('Connect with template management access.');
  if (
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender) ||
    !connection?.domains.some(
      (d) => d.status === 'verified' && d.domain.toLowerCase() === sender.toLowerCase().split('@')[1],
    )
  )
    errors.push('Choose a sender on a verified domain.');
  return [...new Set(errors)];
}
