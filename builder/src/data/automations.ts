import { createBlock, DEFAULT_THEME, type StarterPreset } from './starters';
import type { Brand } from '../bridge/salesforceBridge';
import type { EmailBlock } from '../types/template';

export interface Recipe {
  slug: string;
  name: string;
  object: string;
  recipient: string;
  field: string;
  value: string;
  subject: string;
  body: string;
  timing: string;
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
  timing: dateField ? 'scheduled' : field ? 'update' : 'create',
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
    'Primary_Contact__r.Email',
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
];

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
    !/^[A-Za-z]\w*(\.\w+)?$/.test(r.recipient) ||
    (filter && (!fieldName.test(r.field) || !r.value)) ||
    (scheduled &&
      (!fieldName.test(r.dateField) || !Number.isInteger(r.days) || r.days < 1 || r.days > 365)) ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender) ||
    !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(r.slug) ||
    !r.name.trim()
  )
    throw Error('Check the sender, API names, template ID and schedule. Use 1 to 365 whole days.');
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
  const when = scheduled
    ? '<name>BeforeDue</name><label>Before due date</label><offsetNumber>' +
      -r.days +
      '</offsetNumber><offsetUnit>Days</offsetUnit><recordField>' +
      r.dateField +
      '</recordField><timeSource>RecordField</timeSource>'
    : '<pathType>AsyncAfterCommit</pathType>';
  return `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
<actionCalls><name>SendFairMailer</name><label>Send FairMailer email</label><locationX>176</locationX><locationY>290</locationY>
<actionName>FairMailerSendEmail</actionName><actionType>apex</actionType><flowTransactionModel>Automatic</flowTransactionModel>
${param('sender', 'stringValue', sender)}${param('recipient', 'elementReference', '$Record.' + r.recipient)}
${param('templateSlug', 'stringValue', r.slug)}${param('recordId', 'elementReference', '$Record.Id')}${param('idempotencyKey', 'elementReference', 'EventKey')}
<storeOutputAutomatically>true</storeOutputAutomatically></actionCalls>
<apiVersion>62.0</apiVersion>
<formulas><name>EventKey</name><dataType>String</dataType><expression>{!$Record.Id} &amp; "-${r.slug}"${scheduled ? ' &amp; "-" &amp; TEXT({!$Record.' + r.dateField + '})' : ''}</expression></formulas>
<interviewLabel>${escape(r.name)} {!$Flow.CurrentDateTime}</interviewLabel>
<label>${escape(r.name)}</label><processType>AutoLaunchedFlow</processType>
<start><locationX>50</locationX><locationY>0</locationY>
${filter ? '<doesRequireRecordChangedToMeetCriteria>true</doesRequireRecordChangedToMeetCriteria>' : ''}
<filterLogic>and</filterLogic>
${filter ? '<filters><field>' + r.field + '</field><operator>EqualTo</operator><value><' + kind + '>' + escape(r.value) + '</' + kind + '></value></filters>' : ''}
<object>${r.object}</object><recordTriggerType>${scheduled ? 'CreateAndUpdate' : r.timing === 'create' ? 'Create' : 'Update'}</recordTriggerType>
<scheduledPaths><connector><targetReference>SendFairMailer</targetReference></connector>${when}</scheduledPaths>
<triggerType>RecordAfterSave</triggerType></start><status>Draft</status></Flow>`;
}
