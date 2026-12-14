import type { ConnectionInfo } from '../types/template';

export const sampleOrder = {
  'Order.BillToContact.FirstName': 'Sarah',
  'Order.OrderNumber': '1042',
  'Order.Account.Name': 'Northwind',
  'Order.EffectiveDate': 'Dec 15, 2026',
  'Order.TotalAmount': '129.00',
};

export function guidance(c: ConnectionInfo | null) {
  if (!c) return 'Checking your connection…';
  if (c.needsManageScope || c.issue === 'access')
    return 'Check workspace access and use a Manage key for template sync.';
  if (c.connected) return 'FairMailer is connected.';
  switch (c.issue) {
    case 'invalid':
      return 'FairMailer rejected this key. Replace it in Salesforce, then verify again.';
    case 'credential':
      return 'Salesforce can’t access FairMailer yet. Check the saved key and your permission set.';
    default:
      return 'Connection check unavailable. Retry before changing your settings.';
  }
}

// Only IDs and navigation state belong here. Private browsing can block storage.
export function preferences(user: string) {
  const prefix = 'fm:studio:' + user + ':';
  return {
    read(name: 'step' | 'recent' | 'connected') {
      try {
        return user ? localStorage.getItem(prefix + name) : null;
      } catch {
        return null;
      }
    },
    write(name: 'step' | 'recent' | 'connected', value: string) {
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
