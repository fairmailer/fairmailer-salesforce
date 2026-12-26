import { STARTER_PRESETS } from '../data/starters';
import type { OrgProfile } from '../types/template';
import { preferences, sampleOrder } from './onboarding';

export const choices = [
  { id: 'nonprofit', name: 'Nonprofit', detail: 'Thank donors and prepare annual giving statements.' },
  {
    id: 'staffing',
    name: 'Staffing & recruiting',
    detail: 'Reach candidates and follow up before placements end.',
  },
  {
    id: 'operations',
    name: 'Customer operations',
    detail: 'Send case updates and automate renewal reminders.',
  },
  {
    id: 'other',
    name: 'Other',
    detail: 'Explore welcome emails, order confirmations, receipts and more.',
  },
] as const;

export type Focus = (typeof choices)[number]['id'] | 'auto';

export function readFocus(user: string) {
  const value = preferences(user).read('focus');
  return value === 'auto' ? 'auto' : choices.find((c) => c.id === value)?.id;
}

interface Example {
  title: string;
  body: string;
  label: string;
  value: string;
  action: string;
  values: Record<string, string>;
}

export function personalize(focus: Focus | undefined, org: OrgProfile | null) {
  const cloud = org?.primary === 'nonprofit_cloud' || (org?.hasAgentforceNonprofit && !org.hasNpsp);
  const primary =
    focus === 'nonprofit'
      ? cloud
        ? 'nonprofit_cloud'
        : 'nonprofit_npsp'
      : focus === 'staffing'
        ? 'staffing_ats'
        : focus === 'operations' || focus === 'other'
          ? 'b2b'
          : org?.primary;
  let example: Example | undefined;
  let ids = ['order-confirmation', 'welcome-onboarding', 'case-status-update'];
  if (primary === 'nonprofit_npsp' || primary === 'nonprofit_cloud') {
    const isGift = primary === 'nonprofit_cloud';
    ids = [isGift ? 'afnp-gift-receipt' : 'npsp-donation-receipt', 'annual-household-statement'];
    example = {
      title: 'Thank you for your gift, Sarah!',
      body: 'Your contribution helps us provide meals for local families.',
      label: 'Donation receipt',
      value: '$100.00',
      action: 'Preview donation receipt',
      values: isGift
        ? {
            'GiftTransaction.Donor.Name': 'Sarah Johnson',
            'GiftTransaction.Name': 'Gift #1042',
            'GiftTransaction.TransactionDate': 'Dec 15, 2026',
            'GiftTransaction.CurrentAmount': '100.00',
            org_ein: 'XX-XXXXXXX',
          }
        : {
            'Opportunity.Account.Name': 'Sarah Johnson',
            'Opportunity.Name': 'Gift #1042',
            'Opportunity.CloseDate': 'Dec 15, 2026',
            'Opportunity.Amount': '100.00',
            org_ein: 'XX-XXXXXXX',
          },
    };
  } else if (primary === 'staffing_ats') {
    ids = ['staffing-job-redeploy-alert'];
    example = {
      title: 'Ready for your next role, Sarah?',
      body: 'Your current assignment ends on December 31. Let’s find your next placement.',
      label: 'Placement follow-up',
      value: 'Java Developer',
      action: 'Preview placement follow-up',
      values: {
        'Placement__c.Candidate__r.FirstName': 'Sarah',
        'Placement__c.Name': 'Placement #1042',
        'Placement__c.End_Date__c': 'Dec 31, 2026',
        job_title: 'Java Developer',
        jobs_portal_url: 'https://example.org/jobs',
      },
    };
  } else if (focus === 'other') {
    example = {
      title: 'Thanks for your order, Sarah!',
      body: 'We’ve received your order and will let you know when it ships.',
      label: 'Order #1042',
      value: '$129.00',
      action: 'Preview order confirmation',
      values: sampleOrder,
    };
  } else if (focus === 'operations') {
    ids = ['case-status-update', 'welcome-onboarding', 'order-confirmation'];
    example = {
      title: 'Your case has been updated, Sarah',
      body: 'Our support team is reviewing your billing question.',
      label: 'Case #1042',
      value: 'In progress',
      action: 'Preview case update',
      values: {
        'Case.Contact.FirstName': 'Sarah',
        'Case.CaseNumber': '1042',
        'Case.Subject': 'Billing question',
        'Case.Priority': 'Medium',
        'Case.Status': 'In progress',
        update_note: 'Our team is reviewing your question.',
        portal_url: 'https://example.org/support',
      },
    };
  }
  const picks = ids.map((id) => STARTER_PRESETS.find((p) => p.id === id)!);
  const rest = STARTER_PRESETS.filter((p) => !picks.includes(p));
  if (primary?.startsWith('nonprofit')) {
    rest.sort((a, b) => Number(b.category === 'Nonprofit') - Number(a.category === 'Nonprofit'));
  }
  return { primary, example, picks, starters: example ? [...picks, ...rest] : STARTER_PRESETS };
}

export type Personalization = ReturnType<typeof personalize>;
