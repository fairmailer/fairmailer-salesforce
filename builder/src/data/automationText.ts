import type { Recipe } from './automations';
import { humanize } from './fieldLabels';

export type Slot = 'object' | 'field' | 'value' | 'dateField' | 'days' | 'name' | 'recipient';
export type SentencePart = { text: string; slot?: Slot };

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an ' : 'a ');
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
/** An empty slot names what is missing, so the sentence still reads. */
const or = (s: string, missing: string) => s || missing;
/** IsClosed = true reads as "becomes closed". */
const isFlag = (r: Recipe) => r.value === 'true';
const lead = (r: Recipe) => (r.cadence ? '60, 30 and 7 days' : days(r.days));
const flag = (r: Recipe) => humanize(r.field).replace(/^is /, '');

export function describeTrigger(r: Recipe): string {
  const object = humanize(r.object);
  if (r.timing === 'scheduled') return `${lead(r)} before ${humanize(r.dateField)}`;
  if (r.timing === 'match')
    return `New or updated ${object}, ${isFlag(r) ? flag(r) : r.value.toLowerCase()}`;
  if (r.timing === 'update')
    return `${object.charAt(0).toUpperCase()}${object.slice(1)} becomes ${isFlag(r) ? flag(r) : r.value.toLowerCase()}`;
  return `New ${object}`;
}

export function sentence(r: Recipe): SentencePart[] {
  const object = humanize(r.object);
  const who = humanize(r.recipient);
  const objectPart: SentencePart = { text: or(object, 'record'), slot: 'object' };
  const valuePart: SentencePart = { text: or(r.value.toLowerCase(), 'a value'), slot: 'value' };
  const start: SentencePart[] =
    r.timing === 'scheduled'
      ? [
          r.cadence ? { text: lead(r) } : { text: lead(r), slot: 'days' },
          { text: ` before ${article(object)}` },
          objectPart,
          { text: ' reaches its ' },
          { text: or(humanize(r.dateField), 'date'), slot: 'dateField' },
          { text: ', if ' },
          { text: or(humanize(r.field), 'field'), slot: 'field' },
          { text: ' is ' },
          valuePart,
          { text: ', ' },
        ]
      : r.timing === 'match'
        ? [
            { text: `When ${article(object)}` },
            objectPart,
            { text: isFlag(r) ? ' is created or updated as ' : ' is created or updated with ' },
            { text: isFlag(r) ? flag(r) : or(humanize(r.field), 'field'), slot: 'field' },
            ...(isFlag(r) ? [] : [{ text: ' ' }, valuePart]),
            { text: ', ' },
          ]
      : r.timing === 'update'
        ? isFlag(r)
          ? [
              { text: `When ${article(object)}` },
              objectPart,
              { text: ' becomes ' },
              { text: flag(r), slot: 'field' },
              { text: ', ' },
            ]
          : [
              { text: `When ${article(object)}` },
              objectPart,
              { text: ' changes its ' },
              { text: or(humanize(r.field), 'field'), slot: 'field' },
              { text: ' to ' },
              valuePart,
              { text: ', ' },
            ]
        : [{ text: `When ${article(object)}` }, objectPart, { text: ' is created, ' }];
  return [
    ...start,
    { text: 'send ' },
    { text: `“${or(r.name, 'Untitled')}”`, slot: 'name' },
    { text: ' to ' },
    { text: who === 'email' ? 'its email address' : `the ${or(who, 'recipient')}`, slot: 'recipient' },
    { text: '.' },
  ];
}
