import { createBlock, DEFAULT_THEME, type StarterPreset } from './starters';
import type { Brand } from '../bridge/salesforceBridge';
import type { EmailBlock } from '../types/template';

export interface Recipe {
  slug: string;
  name: string;
  object: string;
  recipient: string;
  caseReplyTo?: string;
  tracking?: boolean;
  amountField?: string;
  appointmentLinks?: Partial<Record<'Confirm' | 'Reschedule' | 'Cancel', string>>;
  field: string;
  value: string;
  subject: string;
  body: string;
  timing: string;
  cadence?: boolean;
  dateField: string;
  days: number;
}
const recipe = (
  slug: string,
  name: string,
  object: string,
  recipient: string,
  subject: string,
  body: string,
  field = '',
  value = '',
  dateField = '',
  days = 0,
): Recipe => ({
  slug,
  name,
  object,
  recipient,
  subject,
  body,
  field,
  value,
  dateField,
  days,
  timing: dateField
    ? 'scheduled'
    : ['npsp-donation-receipt', 'npsp-payment-receipt', 'afnp-gift-receipt'].includes(slug)
      ? 'match'
      : field
        ? 'update'
        : 'create',
});
export const recipes = [
  recipe(
    'lead-received',
    'Confirm an inquiry',
    'Lead',
    'Email',
    'We received your request',
    'Hello {{Lead.FirstName}}, thank you for getting in touch. Our team will review your question and reply to this address.',
  ),
  recipe(
    'case-received',
    'Acknowledge a case',
    'Case',
    'Contact.Email',
    'Case #{{Case.CaseNumber}} received',
    'Your support request is in our queue. Keep case #{{Case.CaseNumber}} for reference.',
  ),
  recipe(
    'case-closed',
    'Close a case',
    'Case',
    'Contact.Email',
    'Case #{{Case.CaseNumber}} resolved',
    'We marked case #{{Case.CaseNumber}} as resolved. Let us know if the issue continues.',
    'IsClosed',
    'true',
  ),
  recipe(
    'order-active',
    'Confirm an order',
    'Order',
    'BillToContact.Email',
    'Order #{{Order.OrderNumber}} confirmed',
    'Your order is confirmed. Order total: {{Order.TotalAmount}}. We will send a separate shipping update.',
    'Status',
    'Activated',
  ),
  recipe(
    'deal-won',
    'Welcome a customer',
    'Opportunity',
    'PrimaryContact.Email',
    'Next steps for {{Opportunity.Account.Name}}',
    'Thank you for choosing us. Your account team will contact you to arrange your kickoff.',
    'IsWon',
    'true',
  ),
  recipe(
    'quote-ready',
    'Share a quote',
    'Quote',
    'Email',
    'Quote {{Quote.QuoteNumber}} is ready',
    'Your quote totals {{Quote.GrandTotal}} and is valid until {{Quote.ExpirationDate}}. Contact your representative with questions.',
    'Status',
    'Presented',
  ),
  recipe(
    'payment-reminder',
    'Remind before payment',
    'Invoice__c',
    'Billing_Email__c',
    'Payment due on {{Invoice__c.Due_Date__c}}',
    'Our records show an outstanding invoice. Please check your payment details or contact billing if you already paid.',
    'Status__c',
    'Open',
    'Due_Date__c',
    3,
  ),
  recipe(
    'payment-receipt',
    'Confirm a payment',
    'Invoice__c',
    'Billing_Email__c',
    'Payment received for {{Invoice__c.Name}}',
    'We received your payment. Keep this email as confirmation for invoice {{Invoice__c.Name}}.',
    'Status__c',
    'Paid',
  ),
  recipe(
    'contract-renewal',
    'Remind before renewal',
    'Contract',
    'CustomerSigned.Email',
    'Contract {{Contract.ContractNumber}} ends soon',
    'Your contract ends on {{Contract.EndDate}}. Contact your account team to review renewal options.',
    'Status',
    'Activated',
    'EndDate',
    30,
  ),
  recipe(
    'contact-welcome',
    'Welcome a contact',
    'Contact',
    'Email',
    'Welcome, {{Contact.FirstName}}',
    'Your account is ready. Reply if you need help getting started.',
  ),
  recipe(
    'appointment-reminder',
    'Remind about a visit',
    'Appointment__c',
    'Email__c',
    'Your appointment is coming up',
    'We look forward to seeing you on {{Appointment__c.Start__c}}. Contact us to reschedule.',
    'Status__c',
    'Confirmed',
    'Start__c',
    1,
  ),
  recipe(
    'account-handoff',
    'Notify the account owner',
    'Account',
    'Owner.Email',
    'New account assigned',
    'Please review {{Account.Name}} and confirm the next customer milestone.',
  ),
  recipe(
    'case-working',
    'Case in progress',
    'Case',
    'Contact.Email',
    'Case #{{Case.CaseNumber}} in progress',
    'Our team is working on your request. Reply with any new details.',
    'Status',
    'Working',
  ),
  recipe(
    'quote-expiring',
    'Remind before quote expiry',
    'Quote',
    'Email',
    'Quote {{Quote.QuoteNumber}} expires soon',
    'Your quote expires on {{Quote.ExpirationDate}}. Contact our team to discuss next steps.',
    'Status',
    'Presented',
    'ExpirationDate',
    3,
  ),
  recipe(
    'event-reminder',
    'Remind an event contact',
    'Event',
    'Who.Email',
    'Upcoming event: {{Event.Subject}}',
    'Your event starts at {{Event.StartDateTime}}. Reply if you need to change the time.',
    'IsAllDayEvent',
    'false',
    'StartDateTime',
    1,
  ),
  recipe(
    'service-visit',
    'Remind about a service appointment',
    'ServiceAppointment',
    'Contact.Email',
    'Your service appointment',
    'Your service visit is scheduled for {{ServiceAppointment.SchedStartTime}}. Reply if you need to change the time.',
    'Status',
    'Scheduled',
    'SchedStartTime',
    1,
  ),
  {
    ...recipe(
      'renewal-series',
      'Contract renewal · 60, 30 and 7 days',
      'Contract',
      'CustomerSigned.Email',
      'Upcoming renewal for {{Contract.ContractNumber}}',
      'Your contract ends on {{Contract.EndDate}}. Reply to discuss your renewal.',
      'Status',
      'Activated',
      'EndDate',
      60,
    ),
    cadence: true,
  },
  ...[14, 7, 1].map((days) =>
    recipe(
      'renewal-' + days + 'd',
      'Renewal in ' + days + (days === 1 ? ' day' : ' days'),
      'Contract',
      'CustomerSigned.Email',
      'Renewal reminder for {{Contract.ContractNumber}}',
      'Your contract ends on {{Contract.EndDate}}. Contact your account team to review renewal options.',
      'Status',
      'Activated',
      'EndDate',
      days,
    ),
  ),
  recipe(
    'npsp-donation-receipt',
    'NPSP donation tax receipt',
    'Opportunity',
    'PrimaryContact.Email',
    'Thank you for your gift of ${{Opportunity.Amount}}',
    'Thank you for supporting {{Opportunity.Account.Name}}. Keep this IRC Section 170 written acknowledgment for your tax records. No goods or services were provided in exchange for this contribution.',
    'IsWon',
    'true',
  ),
  recipe(
    'npsp-payment-receipt',
    'NPSP payment acknowledgment',
    'npe01__OppPayment__c',
    'npe01__Opportunity__r.npsp__Primary_Contact__r.Email',
    'Tax receipt for payment {{npe01__OppPayment__c.Name}}',
    'We received your donation payment of ${{npe01__OppPayment__c.npe01__Payment_Amount__c}} on {{npe01__OppPayment__c.npe01__Payment_Date__c}}. Please keep this acknowledgment for your 501(c)(3) tax records.',
    'npe01__Paid__c',
    'true',
  ),
  recipe(
    'afnp-gift-receipt',
    'Agentforce Nonprofit gift receipt',
    'GiftTransaction',
    'Donor.PersonEmail',
    'Thank you for your gift of ${{GiftTransaction.CurrentAmount}}',
    'Thank you for your contribution on {{GiftTransaction.TransactionDate}}. No goods or services were provided in exchange for this gift. Please retain this email for your tax records.',
    'Status',
    'Paid',
  ),
  recipe(
    'staffing-placement-redeploy',
    'Staffing placement redeployment alert',
    'Placement__c',
    'Candidate__r.Email',
    'Next role options before {{Placement__c.End_Date__c}}',
    'Hi {{Placement__c.Candidate__r.FirstName}}, your current placement {{Placement__c.Name}} ends on {{Placement__c.End_Date__c}}. Reply to review matching assignments ahead of your end date.',
    'Status__c',
    'Active',
    'End_Date__c',
    14,
  ),
];

const NONPROFIT_SLUGS = new Set(['npsp-donation-receipt', 'npsp-payment-receipt', 'afnp-gift-receipt']);
const STAFFING_SLUGS = new Set(['staffing-placement-redeploy']);

export function prioritizeRecipes(primary?: string): Recipe[] {
  if (primary === 'nonprofit_npsp' || primary === 'nonprofit_cloud') {
    return [
      ...recipes.filter((r) => NONPROFIT_SLUGS.has(r.slug)),
      ...recipes.filter((r) => !NONPROFIT_SLUGS.has(r.slug)),
    ];
  }
  if (primary === 'staffing_ats') {
    return [
      ...recipes.filter((r) => STAFFING_SLUGS.has(r.slug)),
      ...recipes.filter((r) => !STAFFING_SLUGS.has(r.slug)),
    ];
  }
  return recipes;
}

export function remapRecipe(current: Recipe, change: Partial<Recipe>): Recipe {
  const next = { ...current, ...change };
  const map = (text: string) =>
    text.replace(/[{]{2}(\s*)([\w]*)\.([\w.]*)(\s*)[}]{2}/g, (token, left, entity, field, right) => {
      if (entity !== current.object) return token;
      const mapped = field === current.dateField && change.dateField !== undefined ? change.dateField : field;
      return '{{' + left + next.object + '.' + mapped + right + '}}';
    });
  if (change.object !== undefined || change.dateField !== undefined) {
    next.subject = map(next.subject);
    next.body = map(next.body);
    if (change.object !== undefined) {
      next.amountField = undefined;
      if (change.object !== 'Case') next.caseReplyTo = undefined;
      next.appointmentLinks = undefined;
    }
  }
  return next;
}

export const defaultBrand: Brand = { company: 'Your team', color: '#2563eb', logo: '', footer: '' };
export function starter(r: Recipe, b: Brand): StarterPreset {
  return {
    id: r.slug,
    name: r.name,
    slug: r.slug,
    category: 'Automation',
    description: r.name,
    targetObject: r.object,
    subject: r.subject,
    preheader: '',
    accentColor: b.color,
    document: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, brandColor: b.color },
      blocks: [
        { ...createBlock('header', b.color), brandName: b.company, logoUrl: b.logo || '', badgeText: '' },
        { ...createBlock('heading'), text: r.subject, color: b.color },
        { ...createBlock('text'), text: r.body },
        ...(r.amountField
          ? [{ ...createBlock('text'), text: 'Amount: {{' + r.object + '.' + r.amountField + '}}' }]
          : []),
        ...(['Confirm', 'Reschedule', 'Cancel'] as const).flatMap((label) => {
          const url = r.appointmentLinks?.[label]?.trim();
          if (!url) return [];
          if (!/^https:\/\/[^\s<>"{}]+\/[^\s<>"]*$/i.test(url))
            throw Error('Use a secure booking URL with a path.');
          return [{ ...createBlock('button', b.color), label, url }];
        }),
        {
          ...createBlock('footer'),
          companyName: b.company,
          address: b.footer || '',
          linkLabel: '',
          linkUrl: '',
          note: '',
        },
      ] as EmailBlock[],
    }),
  };
}

function escape(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export function flowXml(r: Recipe, sender: string) {
  const scheduled = r.timing === 'scheduled';
  const filter = r.timing !== 'create';
  const fieldName = /^[a-zA-Z][a-zA-Z0-9_]*$/;
  if (
    !fieldName.test(r.object) ||
    (r.caseReplyTo &&
      (r.object !== 'Case' || !/^[^\s@<>,;{}]+@[^\s@<>,;{}]+\.[^\s@<>,;{}]+$/.test(r.caseReplyTo))) ||
    !/^[A-Za-z]\w*(\.\w+){0,2}$/.test(r.recipient) ||
    (filter && (!fieldName.test(r.field) || !r.value)) ||
    (scheduled &&
      (!fieldName.test(r.dateField) || !Number.isInteger(r.days) || r.days < 1 || r.days > 365)) ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender) ||
    !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(r.slug) ||
    !r.name.trim()
  )
    throw Error('Review sender, API names, slug and schedule. Use 1–365 whole days.');
  const param = (name: string, type: string, v: string) =>
    '<inputParameters><name>' +
    name +
    '</name><value><' +
    type +
    '>' +
    escape(v) +
    '</' +
    type +
    '></value></inputParameters>';
  const bool = ['true', 'false'].includes(r.value);
  const kind = bool ? 'booleanValue' : 'stringValue';
  const when = (days: number) =>
    scheduled
      ? '<name>BeforeDue</name><label>Before due date</label><offsetNumber>' +
        -days +
        '</offsetNumber><offsetUnit>Days</offsetUnit><recordField>' +
        r.dateField +
        '</recordField><timeSource>RecordField</timeSource>'
      : '<pathType>AsyncAfterCommit</pathType>';
  const primary = r.object === 'Opportunity' && r.recipient === 'PrimaryContact.Email';
  const eventContact = r.object === 'Event' && r.recipient === 'Who.Email';
  const fallback = r.object === 'Case' && r.recipient === 'Contact.Email';
  const address = eventContact
    ? 'FindContact.Email'
    : primary
      ? 'FindPrimary.Contact.Email'
      : fallback
        ? 'CaseAddress'
        : '$Record.' + r.recipient;
  const optOut = eventContact
    ? 'FindContact.HasOptedOutOfEmail'
    : r.object === 'ServiceAppointment' && r.recipient === 'Contact.Email'
      ? '$Record.Contact.HasOptedOutOfEmail'
      : r.object === 'Order' && r.recipient === 'BillToContact.Email'
        ? '$Record.BillToContact.HasOptedOutOfEmail'
        : r.object === 'Contract' && r.recipient === 'CustomerSigned.Email'
          ? '$Record.CustomerSigned.HasOptedOutOfEmail'
          : r.object === 'npe01__OppPayment__c' &&
              r.recipient === 'npe01__Opportunity__r.npsp__Primary_Contact__r.Email'
            ? '$Record.npe01__Opportunity__r.npsp__Primary_Contact__r.HasOptedOutOfEmail'
            : r.object === 'Placement__c' && r.recipient === 'Candidate__r.Email'
              ? '$Record.Candidate__r.HasOptedOutOfEmail'
              : r.object === 'GiftTransaction' && r.recipient === 'Donor.PersonEmail'
                ? '$Record.Donor.PersonHasOptedOutOfEmail'
                : primary
                  ? 'FindPrimary.Contact.HasOptedOutOfEmail'
                  : ['Lead', 'Contact'].includes(r.object) && r.recipient === 'Email'
                    ? '$Record.HasOptedOutOfEmail'
                    : '';
  const condition = (path: string, operator: string, value: boolean) =>
    `<conditions><leftValueReference>${path}</leftValueReference><operator>${operator}</operator><rightValue><booleanValue>${value}</booleanValue></rightValue></conditions>`;
  const decision = `<decisions><name>Eligible</name><label>Check recipient</label><locationX>176</locationX><locationY>190</locationY>
<defaultConnectorLabel>Skip</defaultConnectorLabel>
<rules><name>CanSend</name><conditionLogic>and</conditionLogic>${condition(address, 'IsNull', false)}${optOut ? condition(optOut, 'EqualTo', false) : ''}
<connector><targetReference>SendFairMailer</targetReference></connector><label>Send</label></rules></decisions>`;
  const lookup = eventContact
    ? `<recordLookups><name>FindContact</name><label>Find event contact</label><locationX>176</locationX><locationY>110</locationY>
<assignNullValuesIfNoRecordsFound>true</assignNullValuesIfNoRecordsFound><connector><targetReference>Eligible</targetReference></connector><filterLogic>and</filterLogic>
<filters><field>Id</field><operator>EqualTo</operator><value><elementReference>$Record.WhoId</elementReference></value></filters>
<getFirstRecordOnly>true</getFirstRecordOnly><object>Contact</object><storeOutputAutomatically>true</storeOutputAutomatically></recordLookups>`
    : primary
      ? `<recordLookups><name>FindPrimary</name><label>Find primary contact role</label><locationX>176</locationX><locationY>110</locationY>
<assignNullValuesIfNoRecordsFound>true</assignNullValuesIfNoRecordsFound><connector><targetReference>Eligible</targetReference></connector><filterLogic>and</filterLogic>
<filters><field>OpportunityId</field><operator>EqualTo</operator><value><elementReference>$Record.Id</elementReference></value></filters>
<filters><field>IsPrimary</field><operator>EqualTo</operator><value><booleanValue>true</booleanValue></value></filters>
<getFirstRecordOnly>true</getFirstRecordOnly><object>OpportunityContactRole</object><storeOutputAutomatically>true</storeOutputAutomatically></recordLookups>`
      : '';
  const series = scheduled && r.cadence;
  if (series && r.object !== 'Contract') throw Error('Use the renewal series on Contract.');
  const paths = (series ? [60, 30, 7] : [r.days])
    .map((days) => {
      const suffix = series ? String(days) : '';
      const target = eventContact ? 'FindContact' : primary ? 'FindPrimary' : 'Eligible' + suffix;
      return `<scheduledPaths><connector><targetReference>${target}</targetReference></connector>${when(days)
        .replace('BeforeDue', 'BeforeDue' + suffix)
        .replace(
          'Before due date',
          series ? days + ' days before renewal' : 'Before due date',
        )}</scheduledPaths>`;
    })
    .join('');
  const nodes = (xml: string) =>
    series
      ? [60, 30, 7]
          .map((days, i) =>
            xml
              .replace(/(Eligible|CanSend|SendFairMailer|EventKey)(?=<)/g, '$1' + days)
              .replace('<locationX>176', '<locationX>' + (176 + i * 300))
              .replace('</expression>', ` &amp; "-${days}"</expression>`),
          )
          .join('')
      : xml;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
${nodes(`<actionCalls><name>SendFairMailer</name><label>Send FairMailer email</label><locationX>176</locationX><locationY>290</locationY>
<actionName>FairMailerSendEmail</actionName><actionType>apex</actionType><flowTransactionModel>Automatic</flowTransactionModel>
${param('sender', 'stringValue', sender)}${param('recipient', 'elementReference', address)}
${param('templateSlug', 'stringValue', r.slug)}${param('recordId', 'elementReference', '$Record.Id')}${param('idempotencyKey', 'elementReference', 'EventKey')}${param('retryPath', 'stringValue', r.recipient)}${r.tracking ? param('tracking','booleanValue','true') : ''}${r.caseReplyTo ? param('caseReplyTo', 'stringValue', r.caseReplyTo) : ''}
<storeOutputAutomatically>true</storeOutputAutomatically></actionCalls>`)}
<apiVersion>62.0</apiVersion>
${nodes(decision)}
${fallback ? '<formulas><name>CaseAddress</name><dataType>String</dataType><expression>BLANKVALUE({!$Record.Contact.Email}, {!$Record.SuppliedEmail})</expression></formulas>' : ''}
${nodes(`<formulas><name>EventKey</name><dataType>String</dataType><expression>{!$Record.Id} &amp; "-${r.slug}"${r.object === 'Case' && r.field === 'IsClosed' && r.timing === 'update' && r.value === 'true' ? ' &amp; "-" &amp; TEXT({!$Record.ClosedDate})' : ''}${scheduled ? ' &amp; "-" &amp; TEXT({!$Record.' + r.dateField + '})' : ''}</expression></formulas>`)}
<interviewLabel>${escape(r.name)} {!$Flow.CurrentDateTime}</interviewLabel>
<label>${escape(r.name)}</label><processType>AutoLaunchedFlow</processType>
${lookup}
<start><locationX>50</locationX><locationY>0</locationY>
${filter ? '<doesRequireRecordChangedToMeetCriteria>true</doesRequireRecordChangedToMeetCriteria>' : ''}
<filterLogic>and</filterLogic>
${filter ? '<filters><field>' + r.field + '</field><operator>EqualTo</operator><value><' + kind + '>' + escape(r.value) + '</' + kind + '></value></filters>' : ''}
<object>${r.object}</object><recordTriggerType>${scheduled || r.timing === 'match' ? 'CreateAndUpdate' : r.timing === 'create' ? 'Create' : 'Update'}</recordTriggerType>
${paths}
<triggerType>RecordAfterSave</triggerType></start><status>Draft</status></Flow>`;
}
