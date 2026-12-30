import type { EmailDocument } from '../types/template';

export const SAMPLE_ADDRESS = '100 Market Street, San Francisco, CA 94105';
export const SAMPLE_SITE = 'https://example.com';
const SAMPLE_CONTACT = 'mailto:support@example.com';
export const SAMPLE_LINK = /^(https?:\/\/|mailto:[^?]*@)([\w-]+\.)*example\.(com|org)(?![\w.-])/i;
const MAILBOXES = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|gmx)\./i;

export interface Company {
  name?: string;
  address?: string;
  logo?: string;
  sender?: string;
}

/** The company website, taken from its sending address. Shared mailboxes say nothing about the company. */
export function siteOf(sender = ''): string {
  const domain = sender.trim().toLowerCase().match(/^[^@\s]+@([a-z0-9-]+(\.[a-z0-9-]+)+)$/)?.[1];
  return domain && !MAILBOXES.test(domain) ? `https://${domain}` : '';
}

/** Swaps the sample company in a starter for the org's own details. Unknown details never keep a made-up address. */
export function fillCompany(doc: EmailDocument, company: Company): EmailDocument {
  const name = company.name?.trim();
  const logo = company.logo?.trim();
  const site = siteOf(company.sender);
  // A country alone is what Salesforce returns when nobody entered an address.
  const address = /\d/.test(company.address || '') ? company.address!.trim() : '';
  return {
    ...doc,
    blocks: doc.blocks.map((b) => {
      if (b.type === 'header')
        return {
          ...b,
          brandName: name && (/^Acme/i.test(b.brandName) || b.brandName === '{{app_name}}') ? name : b.brandName,
          logoUrl: b.logoUrl || logo || '',
        };
      if (b.type === 'footer')
        return {
          ...b,
          companyName: name && /^Acme/i.test(b.companyName) ? name : b.companyName,
          address: !b.address || b.address === SAMPLE_ADDRESS ? address : b.address,
          linkUrl: site && b.linkUrl === SAMPLE_CONTACT ? site : b.linkUrl,
        };
      if (b.type === 'button' && site && b.url === SAMPLE_SITE) return { ...b, url: site };
      return b;
    }),
  };
}
