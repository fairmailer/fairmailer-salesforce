import type { BlockType, ColumnChildBlock, EmailBlock, EmailDocument, EmailTheme } from '../types/template';

let idSeq = 1;
export function nextBlockId(prefix = 'blk'): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

export const DEFAULT_THEME: EmailTheme = {
  backdropColor: '#f1f5f9',
  canvasColor: '#ffffff',
  textColor: '#0f172a',
  mutedColor: '#64748b',
  brandColor: '#2563eb',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  contentWidth: 600,
  borderRadius: 12,
};

export function createBlock(type: BlockType, brandColor = DEFAULT_THEME.brandColor): EmailBlock {
  const id = nextBlockId(type);
  switch (type) {
    case 'header':
      return {
        id,
        type: 'header',
        brandName: 'Acme Corp',
        logoUrl: '',
        logoWidth: 132,
        badgeText: 'Transactional',
        align: 'left',
        textColor: '#0f172a',
        padding: { top: 24, right: 32, bottom: 16, left: 32 },
        backgroundColor: '#f8fafc',
      };
    case 'heading':
      return {
        id,
        type: 'heading',
        level: 1,
        text: 'Hello {{Contact.FirstName}},',
        align: 'left',
        color: '#0f172a',
        padding: { top: 18, right: 32, bottom: 6, left: 32 },
      };
    case 'text':
      return {
        id,
        type: 'text',
        text: 'Write your message here. Use **bold**, *italic*, or [links](https://example.com) and insert Salesforce merge fields like {{Contact.FirstName}}.',
        align: 'left',
        fontSize: 15,
        lineHeight: 1.6,
        color: '#334155',
        padding: { top: 8, right: 32, bottom: 12, left: 32 },
      };
    case 'button':
      return {
        id,
        type: 'button',
        label: 'View details',
        url: 'https://example.com',
        align: 'left',
        buttonColor: brandColor,
        textColor: '#ffffff',
        borderRadius: 8,
        fullWidth: false,
        padding: { top: 12, right: 32, bottom: 16, left: 32 },
      };
    case 'image':
      return {
        id,
        type: 'image',
        src: 'https://placehold.co/536x220/e2e8f0/475569?text=Hero+Banner',
        alt: 'Banner illustration',
        href: '',
        width: 536,
        align: 'center',
        borderRadius: 8,
        padding: { top: 12, right: 32, bottom: 12, left: 32 },
      };
    case 'columns':
      return {
        id,
        type: 'columns',
        ratio: '50-50',
        gap: 16,
        padding: { top: 12, right: 32, bottom: 12, left: 32 },
        leftBlocks: [
          {
            id: nextBlockId('col_h'),
            type: 'heading',
            level: 3,
            text: 'Fast delivery',
            align: 'left',
            color: '#0f172a',
            padding: { top: 4, right: 4, bottom: 4, left: 4 },
          },
          {
            id: nextBlockId('col_t'),
            type: 'text',
            text: 'Highlight a key benefit or secondary record detail in the left column.',
            align: 'left',
            fontSize: 13,
            lineHeight: 1.55,
            color: '#475569',
            padding: { top: 2, right: 4, bottom: 4, left: 4 },
          },
        ],
        rightBlocks: [
          {
            id: nextBlockId('col_h'),
            type: 'heading',
            level: 3,
            text: '24/7 support',
            align: 'left',
            color: '#0f172a',
            padding: { top: 4, right: 4, bottom: 4, left: 4 },
          },
          {
            id: nextBlockId('col_t'),
            type: 'text',
            text: 'Stacks cleanly on mobile screens automatically for Gmail and Apple Mail.',
            align: 'left',
            fontSize: 13,
            lineHeight: 1.55,
            color: '#475569',
            padding: { top: 2, right: 4, bottom: 4, left: 4 },
          },
        ],
      };
    case 'keyValue':
      return {
        id,
        type: 'keyValue',
        title: 'Summary',
        borderColor: '#e2e8f0',
        surfaceColor: '#f8fafc',
        padding: { top: 12, right: 32, bottom: 14, left: 32 },
        rows: [
          { id: nextBlockId('row'), label: 'Reference', value: '{{Order.OrderNumber}}' },
          { id: nextBlockId('row'), label: 'Date', value: '{{Order.EffectiveDate}}' },
          { id: nextBlockId('row'), label: 'Total', value: '{{Order.TotalAmount}}', emphasize: true },
        ],
      };
    case 'callout':
      return {
        id,
        type: 'callout',
        tone: 'info',
        title: 'Status update',
        body: 'Important information for {{Contact.FirstName}} appears highlighted here.',
        align: 'left',
        padding: { top: 12, right: 32, bottom: 12, left: 32 },
      };
    case 'divider':
      return {
        id,
        type: 'divider',
        color: '#e2e8f0',
        thickness: 1,
        padding: { top: 12, right: 32, bottom: 12, left: 32 },
      };
    case 'spacer':
      return {
        id,
        type: 'spacer',
        height: 20,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
      };
    case 'html':
      return {
        id,
        type: 'html',
        html: '<p style="margin:0;font-size:14px;color:#334155;">Custom HTML block with <strong>{{Contact.FirstName}}</strong>.</p>',
        padding: { top: 10, right: 32, bottom: 10, left: 32 },
      };
    case 'footer':
      return {
        id,
        type: 'footer',
        companyName: 'Acme Corp',
        address: '100 Market Street, San Francisco, CA 94105',
        note: 'You received this transactional email because of activity on your account.',
        linkLabel: 'Contact Support',
        linkUrl: 'mailto:support@example.com',
        align: 'center',
        color: '#64748b',
        padding: { top: 20, right: 32, bottom: 28, left: 32 },
        backgroundColor: '#f8fafc',
      };
  }
}

export function createColumnChildBlock(
  type: ColumnChildBlock['type'],
  brandColor = DEFAULT_THEME.brandColor
): ColumnChildBlock {
  const b = createBlock(type, brandColor) as ColumnChildBlock;
  b.padding = { top: 4, right: 4, bottom: 6, left: 4 };
  return b;
}

export interface StarterPreset {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  targetObject: string;
  subject: string;
  preheader: string;
  accentColor: string;
  document: () => EmailDocument;
}

export const STARTER_PRESETS: StarterPreset[] = [
  {
    id: 'order-confirmation',
    name: 'Order Confirmation',
    slug: 'order-confirmation',
    category: 'Commerce',
    description: 'Order receipt with summary table, tracking CTA, and Salesforce Order merge fields.',
    targetObject: 'Order',
    subject: 'Order #{{Order.OrderNumber}} confirmed',
    preheader: 'Thanks for your order — here is your receipt and summary.',
    accentColor: '#2563eb',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#2563eb' },
      blocks: [
        {
          ...(createBlock('header', '#2563eb') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Acme Store',
          badgeText: 'Order Confirmed',
        },
        {
          ...(createBlock('heading', '#2563eb') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Thanks for your order, {{Order.BillToContact.FirstName}}!',
        },
        {
          ...(createBlock('text', '#2563eb') as Extract<EmailBlock, { type: 'text' }>),
          text: 'We have received your order **#{{Order.OrderNumber}}** and our team is preparing it now. You will receive another update as soon as it ships.',
        },
        {
          ...(createBlock('keyValue', '#2563eb') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Order Summary',
          rows: [
            { id: nextBlockId('r'), label: 'Order Number', value: '#{{Order.OrderNumber}}' },
            { id: nextBlockId('r'), label: 'Order Date', value: '{{Order.EffectiveDate}}' },
            { id: nextBlockId('r'), label: 'Account', value: '{{Order.Account.Name}}' },
            { id: nextBlockId('r'), label: 'Total Paid', value: '${{Order.TotalAmount}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('button', '#2563eb') as Extract<EmailBlock, { type: 'button' }>),
          label: 'Track your order',
          url: 'https://example.com/orders/{{Order.OrderNumber}}',
        },
        createBlock('divider', '#2563eb'),
        {
          ...(createBlock('footer', '#2563eb') as Extract<EmailBlock, { type: 'footer' }>),
          companyName: 'Acme Store',
          note: 'Questions about your order? Reply to this email and our team will help.',
        },
      ],
    }),
  },
  {
    id: 'payment-receipt',
    name: 'Invoice & Payment Receipt',
    slug: 'payment-receipt',
    category: 'Billing',
    description: 'Clean billing confirmation with paid callout badge and invoice breakdown.',
    targetObject: 'Account',
    subject: 'Payment receipt for {{Account.Name}} (#{{invoice_number}})',
    preheader: 'Payment of {{amount_paid}} has been received.',
    accentColor: '#059669',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#059669' },
      blocks: [
        {
          ...(createBlock('header', '#059669') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Acme Billing',
          badgeText: 'Paid',
        },
        {
          ...(createBlock('callout', '#059669') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'success',
          title: 'Payment Received',
          body: 'We received **{{amount_paid}}** for **{{Account.Name}}**. No further action is required.',
        },
        {
          ...(createBlock('keyValue', '#059669') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Receipt Details',
          rows: [
            { id: nextBlockId('r'), label: 'Invoice Number', value: '#{{invoice_number}}' },
            { id: nextBlockId('r'), label: 'Billed To', value: '{{Account.Name}}' },
            { id: nextBlockId('r'), label: 'Payment Date', value: '{{payment_date}}' },
            { id: nextBlockId('r'), label: 'Amount Paid', value: '{{amount_paid}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('button', '#059669') as Extract<EmailBlock, { type: 'button' }>),
          label: 'Download PDF Receipt',
          url: '{{receipt_url}}',
          buttonColor: '#059669',
        },
        createBlock('footer', '#059669'),
      ],
    }),
  },
  {
    id: 'welcome-onboarding',
    name: 'Welcome Onboarding',
    slug: 'welcome-onboarding',
    category: 'Lifecycle',
    description: 'Warm customer onboarding with 2-column feature highlights and getting-started CTA.',
    targetObject: 'Contact',
    subject: 'Welcome to {{app_name}}, {{Contact.FirstName}}!',
    preheader: 'Your account is ready — here are two quick steps to get started.',
    accentColor: '#4f46e5',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#4f46e5' },
      blocks: [
        {
          ...(createBlock('header', '#4f46e5') as Extract<EmailBlock, { type: 'header' }>),
          brandName: '{{app_name}}',
          badgeText: 'Welcome',
        },
        {
          ...(createBlock('heading', '#4f46e5') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Welcome aboard, {{Contact.FirstName}}!',
        },
        {
          ...(createBlock('text', '#4f46e5') as Extract<EmailBlock, { type: 'text' }>),
          text: 'Your workspace for **{{Contact.Account.Name}}** is live. Here is how to get value in your first five minutes:',
        },
        createBlock('columns', '#4f46e5'),
        {
          ...(createBlock('button', '#4f46e5') as Extract<EmailBlock, { type: 'button' }>),
          label: 'Open your dashboard',
          url: '{{action_url}}',
          buttonColor: '#4f46e5',
        },
        createBlock('footer', '#4f46e5'),
      ],
    }),
  },
  {
    id: 'case-status-update',
    name: 'Case Status Update',
    slug: 'case-status-update',
    category: 'Service',
    description: 'Service Cloud update showing Case number, current status, and agent notes.',
    targetObject: 'Case',
    subject: 'Update on Case #{{Case.CaseNumber}}: {{Case.Subject}}',
    preheader: 'Your support case status is now {{Case.Status}}.',
    accentColor: '#0284c7',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#0284c7' },
      blocks: [
        {
          ...(createBlock('header', '#0284c7') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Support Center',
          badgeText: 'Case #{{Case.CaseNumber}}',
        },
        {
          ...(createBlock('heading', '#0284c7') as Extract<EmailBlock, { type: 'heading' }>),
          level: 2,
          text: 'Hi {{Case.Contact.FirstName}}, your case has been updated',
        },
        {
          ...(createBlock('callout', '#0284c7') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'info',
          title: 'Current Status: {{Case.Status}}',
          body: 'Subject: **{{Case.Subject}}**\nPriority: {{Case.Priority}}',
        },
        {
          ...(createBlock('text', '#0284c7') as Extract<EmailBlock, { type: 'text' }>),
          text: '{{update_note}}',
        },
        {
          ...(createBlock('button', '#0284c7') as Extract<EmailBlock, { type: 'button' }>),
          label: 'View Case in Portal',
          url: '{{portal_url}}',
          buttonColor: '#0284c7',
        },
        createBlock('footer', '#0284c7'),
      ],
    }),
  },
  {
    id: 'verification-code',
    name: 'Verification / OTP Code',
    slug: 'verification-code',
    category: 'Security',
    description: 'High-contrast one-time verification code layout for portal logins and 2FA.',
    targetObject: 'Contact',
    subject: 'Your verification code is {{code}}',
    preheader: 'Use code {{code}} within 15 minutes to verify your sign-in.',
    accentColor: '#0f172a',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#0f172a' },
      blocks: [
        {
          ...(createBlock('header', '#0f172a') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Security Notice',
          badgeText: 'One-Time Code',
          align: 'center',
        },
        {
          ...(createBlock('heading', '#0f172a') as Extract<EmailBlock, { type: 'heading' }>),
          level: 2,
          text: 'Verify your sign-in',
          align: 'center',
        },
        {
          ...(createBlock('text', '#0f172a') as Extract<EmailBlock, { type: 'text' }>),
          text: 'Hi {{Contact.FirstName}}, enter the code below to complete your sign-in. It expires in 15 minutes.',
          align: 'center',
        },
        {
          ...(createBlock('callout', '#0f172a') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'code',
          title: 'Verification Code',
          body: '{{code}}',
          align: 'center',
        },
        {
          ...(createBlock('text', '#0f172a') as Extract<EmailBlock, { type: 'text' }>),
          text: 'If you did not request this code, you can safely ignore this message.',
          align: 'center',
          fontSize: 13,
          color: '#64748b',
        },
        createBlock('footer', '#0f172a'),
      ],
    }),
  },
  {
    id: 'blank',
    name: 'Blank Template',
    slug: 'new-template',
    category: 'Basic',
    description: 'Start from a clean minimal transactional layout.',
    targetObject: 'Contact',
    subject: 'Hello {{Contact.FirstName}}',
    preheader: '',
    accentColor: '#2563eb',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME },
      blocks: [
        createBlock('header'),
        createBlock('heading'),
        createBlock('text'),
        createBlock('button'),
        createBlock('footer'),
      ],
    }),
  },
];
