import type { ConnectionInfo } from '../types/template';

export const sampleOrder = {
  'Order.BillToContact.FirstName': 'Sarah',
  'Order.OrderNumber': '1042',
  'Order.Account.Name': 'Northwind',
  'Order.EffectiveDate': 'Dec 15, 2026',
  'Order.TotalAmount': '129.00',
};

export function guidance(c: ConnectionInfo | null, firstRun = false) {
  if (!c) return 'Checking your connection…';
  if (c.issue === 'wrong_app')
    return 'This key was made for another app. Create a key for FairMailer for Salesforce, then replace the saved one.';
  if (c.issue === 'plan')
    return 'This key needs a FairMailer for Salesforce plan. An Email API plan does not cover it.';
  if (c.needsManageScope || c.issue === 'access')
    return 'This key cannot manage templates. Send-only keys work in Flows and record actions, while Template Studio needs a Manage key.';
  if (c.connected) return 'FairMailer is connected.';
  switch (c.issue) {
    case 'invalid':
      return 'FairMailer rejected this key. Replace it in Salesforce, then verify again.';
    case 'credential':
      return firstRun
        ? "Ready to design locally · Connect FairMailer whenever you're ready to send."
        : 'Salesforce can’t access FairMailer yet. Check the saved key and your permission set.';
    default:
      return 'Connection check unavailable. Retry before changing your settings.';
  }
}

type PrefKey = 'focus' | 'step' | 'recent' | 'connected' | 'starBannerDismissed' | 'hideNext';

// Only IDs and navigation state belong here. Private browsing can block storage.
export function preferences(user: string) {
  const prefix = 'fm:studio:' + user + ':';
  return {
    read(name: PrefKey) {
      try {
        return user ? localStorage.getItem(prefix + name) : null;
      } catch {
        return null;
      }
    },
    write(name: PrefKey, value: string) {
      try {
        if (user) localStorage.setItem(prefix + name, value);
      } catch {
        /* optional */
      }
    },
  };
}

export function canSimulate(c: ConnectionInfo | null) {
  return !!c?.connected && c.keyKind === 'test' && c.keyScope === 'manage';
}
