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
    case 'items':
      return { id, type: 'items', padding: { top: 8, right: 32, bottom: 8, left: 32 } };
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
            text: 'Get set up',
            align: 'left',
            color: '#0f172a',
            padding: { top: 4, right: 4, bottom: 4, left: 4 },
          },
          {
            id: nextBlockId('col_t'),
            type: 'text',
            text: 'Sign in, check your details and invite the people you work with.',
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
            text: 'Ask us anything',
            align: 'left',
            color: '#0f172a',
            padding: { top: 4, right: 4, bottom: 4, left: 4 },
          },
          {
            id: nextBlockId('col_t'),
            type: 'text',
            text: 'Reply to this email and our team will help you with the next step.',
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

/** Pictures are public so every inbox can load them. Source: scripts/email-art.cpp. */
const ART = 'https://fairmailer.com/email/';

interface Picture {
  id: string;
  name: string;
  category: string;
  description: string;
  subject: string;
  preheader: string;
  color: string;
  art: string;
  alt: string;
  heading: string;
  text: string;
  details?: [string, string][];
  button?: [string, string];
  sign?: string;
}

function stories(block: Extract<EmailBlock, { type: 'columns' }>) {
  const fill = (blocks: ColumnChildBlock[], title: string, body: string) =>
    blocks.map((b) => (b.type === 'heading' ? { ...b, text: title } : b.type === 'text' ? { ...b, text: body } : b));
  return {
    ...block,
    padding: { top: 8, right: 32, bottom: 28, left: 32 },
    leftBlocks: fill(block.leftBlocks, 'What’s new', 'See what our team has been working on this month.'),
    rightBlocks: fill(block.rightBlocks, 'Say hello', 'Have a question or an idea? We are always glad to hear from you.'),
  };
}

function pictured(p: Picture): StarterPreset {
  return {
    id: p.id,
    name: p.name,
    slug: p.id,
    category: p.category,
    description: p.description,
    targetObject: 'Contact',
    subject: p.subject,
    preheader: p.preheader,
    accentColor: p.color,
    document: () => {
      const make = <T extends BlockType>(type: T) => createBlock(type, p.color) as Extract<EmailBlock, { type: T }>;
      const text = (value: string, top: number, bottom: number) => ({
        ...make('text'),
        text: value,
        align: 'center' as const,
        fontSize: 16,
        lineHeight: 1.65,
        padding: { top, right: 48, bottom, left: 48 },
      });
      return {
        version: 1,
        theme: { ...DEFAULT_THEME, brandColor: p.color },
        blocks: [
          {
            ...make('header'),
            badgeText: '',
            align: 'center',
            backgroundColor: '#ffffff',
            padding: { top: 22, right: 32, bottom: 20, left: 32 },
          },
          {
            ...make('image'),
            src: ART + p.art + '.jpg',
            alt: p.alt,
            width: 600,
            borderRadius: 0,
            padding: { top: 0, right: 0, bottom: 0, left: 0 },
          },
          {
            ...make('heading'),
            text: p.heading,
            align: 'center',
            padding: { top: 36, right: 40, bottom: 8, left: 40 },
          },
          text(p.text, 4, p.details || p.button ? 16 : 20),
          ...(p.details
            ? [
                {
                  ...make('keyValue'),
                  title: '',
                  rows: p.details.map(([label, value]) => ({ id: nextBlockId('r'), label, value })),
                },
              ]
            : []),
          ...(p.button
            ? [
                {
                  ...make('button'),
                  label: p.button[0],
                  url: p.button[1],
                  align: 'center' as const,
                  borderRadius: 24,
                  padding: { top: 8, right: 32, bottom: 24, left: 32 },
                },
              ]
            : []),
          ...(p.id === 'monthly-newsletter' ? [make('divider'), stories(make('columns'))] : []),
          ...(p.sign ? [text(p.sign, 0, 36)] : []),
          {
            ...make('footer'),
            note: 'You received this email because you are in touch with us.',
            linkLabel: 'Contact us',
          },
        ],
      };
    },
  };
}

const PICTURED: StarterPreset[] = [
  pictured({
    id: 'merry-christmas',
    name: 'Merry Christmas',
    category: 'Seasonal',
    description: 'A warm Christmas card for customers, donors or partners.',
    subject: 'Merry Christmas, {{Contact.FirstName}}',
    preheader: 'Warm wishes from all of us.',
    color: '#9f1d2b',
    art: 'christmas',
    alt: 'Merry Christmas',
    heading: 'Warm wishes, {{Contact.FirstName}}',
    text: 'Thank you for being part of our year. We hope the days ahead bring you rest, good company and plenty of joy.',
    sign: 'With gratitude,\n**From all of us**',
  }),
  pictured({
    id: 'happy-new-year',
    name: 'Happy New Year',
    category: 'Seasonal',
    description: 'A New Year card that works every year.',
    subject: 'Happy New Year, {{Contact.FirstName}}!',
    preheader: 'Here’s to a bright year ahead.',
    color: '#1d3a7d',
    art: 'new-year',
    alt: 'Happy New Year',
    heading: 'Here’s to a bright year, {{Contact.FirstName}}',
    text: 'Thank you for the year we shared. We wish you health, happiness and good things to look forward to in the months ahead.',
    sign: 'See you in the new year,\n**From all of us**',
  }),
  pictured({
    id: 'warm-welcome',
    name: 'Warm Welcome',
    category: 'Lifecycle',
    description: 'A friendly first email with one clear next step.',
    subject: 'Hello {{Contact.FirstName}}, welcome!',
    preheader: 'We’re glad you’re here.',
    color: '#c2412d',
    art: 'welcome',
    alt: 'Hello',
    heading: 'We’re glad you’re here, {{Contact.FirstName}}',
    text: 'Thank you for joining us. Take a look around, and get in touch if there is anything we can help with.',
    button: ['Get started', 'https://example.com'],
  }),
  pictured({
    id: 'monthly-newsletter',
    name: 'Monthly Newsletter',
    category: 'Marketing',
    description: 'A monthly hello that is ready to send, or to fill with your own stories.',
    subject: 'This month’s news, {{Contact.FirstName}}',
    preheader: 'What is new, and how to reach us.',
    color: '#2f6459',
    art: 'newsletter',
    alt: 'A newspaper beside a cup of coffee',
    heading: 'Good reads for {{Contact.FirstName}}',
    text: 'Thank you for reading along with us. Our latest stories, updates and dates are all in one place, ready when you have a quiet moment.',
    button: ['Read the latest', 'https://example.com'],
  }),
  pictured({
    id: 'event-invitation',
    name: 'Event Invitation',
    category: 'Events',
    description: 'An evening invitation with date, time and place.',
    subject: '{{Contact.FirstName}}, you’re invited',
    preheader: 'Save your seat for an evening with us.',
    color: '#6d3a7c',
    art: 'event',
    alt: 'You’re invited',
    heading: 'Join us for the evening, {{Contact.FirstName}}',
    text: 'Good food, good music and people you will enjoy meeting. We would love to see you there.',
    details: [
      ['Date', '{{event_date}}'],
      ['Time', '{{event_time}}'],
      ['Place', '{{event_place}}'],
    ],
    button: ['Save my seat', 'https://example.com/rsvp'],
  }),
  pictured({
    id: 'happy-birthday',
    name: 'Happy Birthday',
    category: 'Lifecycle',
    description: 'A birthday card, ready for a yearly automation.',
    subject: 'Happy birthday, {{Contact.FirstName}}!',
    preheader: 'Make a wish.',
    color: '#c23a59',
    art: 'birthday',
    alt: 'A birthday cake with candles and balloons',
    heading: 'Happy birthday, {{Contact.FirstName}}!',
    text: 'Today is all about you. We hope it is filled with cake, laughter and the people you love most.',
    sign: 'Best wishes,\n**From all of us**',
  }),
];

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
  ...PICTURED,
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
    id: 'npsp-donation-receipt',
    name: 'Nonprofit Donation Tax Receipt (IRC 170)',
    slug: 'npsp-donation-receipt',
    category: 'Nonprofit',
    description: '501(c)(3) instant gift acknowledgment with IRC Section 170 tax-deductibility notice for NPSP.',
    targetObject: 'Opportunity',
    subject: 'Thank you for your tax-deductible gift of ${{Opportunity.Amount}}',
    preheader: 'Official 501(c)(3) donation acknowledgment for your tax records.',
    accentColor: '#047857',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#047857' },
      blocks: [
        {
          ...(createBlock('header', '#047857') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Hope Community Foundation',
          badgeText: '501(c)(3) Tax Receipt',
        },
        {
          ...(createBlock('heading', '#047857') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Thank you for your generous gift!',
        },
        {
          ...(createBlock('text', '#047857') as Extract<EmailBlock, { type: 'text' }>),
          text: 'Your support directly powers our mission. Please retain this email as your official written acknowledgment under IRS IRC Section 170.',
        },
        {
          ...(createBlock('keyValue', '#047857') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Gift Summary',
          rows: [
            { id: nextBlockId('r'), label: 'Donor / Household', value: '{{Opportunity.Account.Name}}' },
            { id: nextBlockId('r'), label: 'Gift Date', value: '{{Opportunity.CloseDate}}' },
            { id: nextBlockId('r'), label: 'Gift Reference', value: '{{Opportunity.Name}}' },
            { id: nextBlockId('r'), label: 'Tax-Deductible Amount', value: '${{Opportunity.Amount}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('callout', '#047857') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'info',
          title: 'IRS IRC Section 170 Disclosure',
          body: 'No goods or services were provided in exchange for this contribution. Federal Tax ID (EIN): **{{org_ein}}**.',
        },
        createBlock('footer', '#047857'),
      ],
    }),
  },
  {
    id: 'afnp-gift-receipt',
    name: 'Agentforce Nonprofit Gift Receipt',
    slug: 'afnp-gift-receipt',
    category: 'Nonprofit',
    description: 'Instant GiftTransaction receipt mapped for Salesforce Agentforce Nonprofit & Person Accounts.',
    targetObject: 'GiftTransaction',
    subject: 'Thank you for your gift of ${{GiftTransaction.CurrentAmount}}',
    preheader: 'Your official donation receipt and tax acknowledgment.',
    accentColor: '#0f766e',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#0f766e' },
      blocks: [
        {
          ...(createBlock('header', '#0f766e') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Hope Community Foundation',
          badgeText: 'Donation Receipt',
        },
        {
          ...(createBlock('heading', '#0f766e') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Thank you, {{GiftTransaction.Donor.Name}}!',
        },
        {
          ...(createBlock('text', '#0f766e') as Extract<EmailBlock, { type: 'text' }>),
          text: 'We have recorded your contribution. Please keep this message for your 501(c)(3) tax records.',
        },
        {
          ...(createBlock('keyValue', '#0f766e') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Transaction Details',
          rows: [
            { id: nextBlockId('r'), label: 'Transaction', value: '{{GiftTransaction.Name}}' },
            { id: nextBlockId('r'), label: 'Date', value: '{{GiftTransaction.TransactionDate}}' },
            { id: nextBlockId('r'), label: 'Amount', value: '${{GiftTransaction.CurrentAmount}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('callout', '#0f766e') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'success',
          title: 'Tax Deductibility',
          body: 'No goods or services were provided in consideration for this gift. EIN: **{{org_ein}}**.',
        },
        createBlock('footer', '#0f766e'),
      ],
    }),
  },
  {
    id:'annual-household-statement', name:'Annual household statement', slug:'annual-household-statement',
    category:'Nonprofit',targetObject:'Account',description:'One itemized summary per account from approved gifts in Bulk Send.',
    subject:'Your {{tax_year}} giving statement',preheader:'An itemized summary for {{Account.Name}}.',accentColor:'#15803d',
    document:()=>({version:1,theme:DEFAULT_THEME,blocks:[
      {...(createBlock('heading') as Extract<EmailBlock,{type:'heading'}>),text:'Thank you, {{Account.Name}}'},
      {...(createBlock('text') as Extract<EmailBlock,{type:'text'}>),text:'Gifts received in {{tax_year}} · {{gift_lines}}'},
      {...(createBlock('heading') as Extract<EmailBlock,{type:'heading'}>),text:'Total received · {{total_gifts}} {{currency}}'},
      {...(createBlock('text') as Extract<EmailBlock,{type:'text'}>),text:'{{organization}} · EIN {{org_ein}}. {{acknowledgment}}'},
      createBlock('footer')
    ]}),
  },
  {
    id: 'npsp-year-end-tax-statement',
    name: 'Year-End Consolidated Tax Statement',
    slug: 'npsp-year-end-tax-statement',
    category: 'Nonprofit',
    description: 'Annual donor giving statement mapped to NPSP Contact Total Gifts Last Year (filter > 0 in Bulk Send).',
    targetObject: 'Contact',
    subject: 'Your {{tax_year}} Annual Charitable Giving Statement',
    preheader: 'Consolidated 501(c)(3) tax summary for {{Contact.FirstName}}.',
    accentColor: '#15803d',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#15803d' },
      blocks: [
        {
          ...(createBlock('header', '#15803d') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Hope Community Foundation',
          badgeText: 'Annual Tax Statement',
        },
        {
          ...(createBlock('heading', '#15803d') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Thank you for standing with us in {{tax_year}}, {{Contact.FirstName}}',
        },
        {
          ...(createBlock('text', '#15803d') as Extract<EmailBlock, { type: 'text' }>),
          text: 'Below is your consolidated tax-deductible giving summary for **{{Contact.Account.Name}}**. Please retain this statement for your federal tax return.',
        },
        {
          ...(createBlock('keyValue', '#15803d') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Annual Giving Total',
          rows: [
            { id: nextBlockId('r'), label: 'Donor / Household', value: '{{Contact.Account.Name}}' },
            { id: nextBlockId('r'), label: 'Tax Year', value: '{{tax_year}}' },
            { id: nextBlockId('r'), label: 'Total Deductible Gifts', value: '${{Contact.npo02__OppAmountLastYear__c}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('callout', '#15803d') as Extract<EmailBlock, { type: 'callout' }>),
          tone: 'info',
          title: 'IRC Section 170 Statement',
          body: 'No goods or services were provided in exchange for these contributions unless itemized separately. Federal EIN: **{{org_ein}}**.',
        },
        createBlock('footer', '#15803d'),
      ],
    }),
  },
  {
    id: 'staffing-job-redeploy-alert',
    name: 'Staffing Placement & Job Alert',
    slug: 'staffing-job-redeploy-alert',
    category: 'Staffing ATS',
    description: 'Opted-in candidate redeployment & matching role alert from Custom ATS Objects (Bullhorn TR1__, Placement__c).',
    targetObject: 'Placement__c',
    subject: 'Next assignment options before {{Placement__c.End_Date__c}}',
    preheader: 'Your current placement wraps up soon — review matching openings.',
    accentColor: '#7c3aed',
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: '#7c3aed' },
      blocks: [
        {
          ...(createBlock('header', '#7c3aed') as Extract<EmailBlock, { type: 'header' }>),
          brandName: 'Talent Partners Staffing',
          badgeText: 'Placement Update',
        },
        {
          ...(createBlock('heading', '#7c3aed') as Extract<EmailBlock, { type: 'heading' }>),
          text: 'Hi {{Placement__c.Candidate__r.FirstName}}, let’s line up your next role',
        },
        {
          ...(createBlock('text', '#7c3aed') as Extract<EmailBlock, { type: 'text' }>),
          text: 'Your current assignment (**{{job_title}}**) is scheduled to conclude on **{{Placement__c.End_Date__c}}**. Reply directly to this email or pick a time below so we can match you before your end date.',
        },
        {
          ...(createBlock('keyValue', '#7c3aed') as Extract<EmailBlock, { type: 'keyValue' }>),
          title: 'Current Assignment',
          rows: [
            { id: nextBlockId('r'), label: 'Placement', value: '{{Placement__c.Name}}' },
            { id: nextBlockId('r'), label: 'Role', value: '{{job_title}}' },
            { id: nextBlockId('r'), label: 'Scheduled End Date', value: '{{Placement__c.End_Date__c}}', emphasize: true },
          ],
        },
        {
          ...(createBlock('button', '#7c3aed') as Extract<EmailBlock, { type: 'button' }>),
          label: 'View matching open roles',
          url: '{{jobs_portal_url}}',
          buttonColor: '#7c3aed',
        },
        createBlock('footer', '#7c3aed'),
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
