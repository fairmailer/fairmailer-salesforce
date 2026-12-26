export type Dismissible = 'weekly' | 'review';
export interface NextStep {
  kind: 'issues' | 'draft' | Dismissible;
  title: string;
  detail: string;
  action: string;
}

/** The one thing worth doing next. Problems come first, then unfinished work, then habits. */
export function nextStep(s: {
  bounced: number;
  issues: number;
  delivered: number;
  draft?: string;
  /** Undefined while unknown, so nothing is offered on a guess. */
  weekly?: boolean;
  hidden: Dismissible[];
}): NextStep | null {
  if (s.issues > 0) {
    const one = s.issues === 1;
    const all = s.bounced === s.issues;
    return {
      kind: 'issues',
      title: all
        ? `${s.issues.toLocaleString()} ${one ? 'address' : 'addresses'} bounced`
        : `${s.issues.toLocaleString()} ${one ? 'email needs' : 'emails need'} attention`,
      detail: all ? 'Correct the address before you send again.' : 'See what went wrong and which ones you can retry.',
      action: 'Review now',
    };
  }
  if (s.draft)
    return {
      kind: 'draft',
      title: `Finish ${s.draft}`,
      detail: 'This template is saved but not ready to send yet.',
      action: 'Open template',
    };
  if (s.delivered > 0 && s.weekly === false && !s.hidden.includes('weekly'))
    return {
      kind: 'weekly',
      title: 'Get these numbers every Monday',
      detail: 'A short summary in your inbox. You can turn it off under Activity.',
      action: 'Email me on Mondays',
    };
  if (s.delivered >= 10 && !s.hidden.includes('review'))
    return {
      kind: 'review',
      title: `${s.delivered.toLocaleString()} emails delivered`,
      detail: 'Would you tell other Salesforce teams how it went? Good or bad, both help.',
      action: 'Write a short review',
    };
  return null;
}
