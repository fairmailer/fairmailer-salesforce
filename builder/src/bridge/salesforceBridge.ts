import type { Recipe } from '../data/automations';
import { compileEmailHtml, compileEmailText, extractVariables } from '../compiler/compileEmail';
import { STARTER_PRESETS } from '../data/starters';
import type {
  BootstrapPayload,
  BulkDispatchResult,
  BulkPreviewResult,
  BulkRunStatus,
  CampaignOption,
  ConnectionInfo,
  HealthInfo,
  HealthSetting,
  ImportRemoteResult,
  MergeFieldOption,
  RecordSearchOption,
  SObjectOption,
  SalesforceTemplateOption,
  SaveTemplateInput,
  SavedAudience,
  SendTestEmailInput,
  SendTestEmailResult,
  StatusSyncResult,
  SyncScheduleInfo,
  TemplateContent,
  TemplateHistory,
  TemplateRecord,
  TemplateVersion,
  TemplateSource,
  TrackingSetup,
} from '../types/template';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

const STORAGE_KEY = 'fairmailer_sf_studio_templates_v1';

const MOCK_OBJECTS: SObjectOption[] = [
  { apiName: 'Contact', label: 'Contact', isCustom: false },
  { apiName: 'Lead', label: 'Lead', isCustom: false },
  { apiName: 'Account', label: 'Account', isCustom: false },
  { apiName: 'Opportunity', label: 'Opportunity', isCustom: false },
  { apiName: 'Case', label: 'Case', isCustom: false },
  { apiName: 'Order', label: 'Order', isCustom: false },
  { apiName: 'GiftTransaction', label: 'Gift Transaction (Agentforce Nonprofit)', isCustom: false },
  { apiName: 'npe01__OppPayment__c', label: 'NPSP Payment', isCustom: true },
  { apiName: 'Placement__c', label: 'Staffing Placement', isCustom: true },
  { apiName: 'CampaignMember', label: 'Campaign Member', isCustom: false },
  { apiName: 'User', label: 'User', isCustom: false },
];

const MOCK_FIELDS: Record<string, MergeFieldOption[]> = {
  Contact: [
    { apiName: 'FirstName', label: 'First Name', type: 'STRING', mergeToken: '{{Contact.FirstName}}', group: 'Direct' },
    { apiName: 'LastName', label: 'Last Name', type: 'STRING', mergeToken: '{{Contact.LastName}}', group: 'Direct' },
    { apiName: 'Email', label: 'Email', type: 'EMAIL', mergeToken: '{{Contact.Email}}', group: 'Direct' },
    { apiName: 'Title', label: 'Title', type: 'STRING', mergeToken: '{{Contact.Title}}', group: 'Direct' },
    { apiName: 'Phone', label: 'Phone', type: 'PHONE', mergeToken: '{{Contact.Phone}}', group: 'Direct' },
    { apiName: 'npo02__OppAmountLastYear__c', label: 'Total Gifts Last Year (NPSP)', type: 'CURRENCY', mergeToken: '{{Contact.npo02__OppAmountLastYear__c}}', group: 'Direct' },
    { apiName: 'Account.Name', label: 'Account > Account Name', type: 'STRING', mergeToken: '{{Contact.Account.Name}}', group: 'Related' },
    { apiName: 'Owner.Name', label: 'Owner > Full Name', type: 'STRING', mergeToken: '{{Contact.Owner.Name}}', group: 'Related' },
    { apiName: 'Owner.Email', label: 'Owner > Email', type: 'EMAIL', mergeToken: '{{Contact.Owner.Email}}', group: 'Related' },
  ],
  Order: [
    { apiName: 'OrderNumber', label: 'Order Number', type: 'STRING', mergeToken: '{{Order.OrderNumber}}', group: 'Direct' },
    { apiName: 'Status', label: 'Status', type: 'PICKLIST', mergeToken: '{{Order.Status}}', group: 'Direct' },
    { apiName: 'EffectiveDate', label: 'Order Start Date', type: 'DATE', mergeToken: '{{Order.EffectiveDate}}', group: 'Direct' },
    { apiName: 'TotalAmount', label: 'Order Amount', type: 'CURRENCY', mergeToken: '{{Order.TotalAmount}}', group: 'Direct' },
    { apiName: 'Account.Name', label: 'Account > Account Name', type: 'STRING', mergeToken: '{{Order.Account.Name}}', group: 'Related' },
    { apiName: 'BillToContact.FirstName', label: 'Bill To Contact > First Name', type: 'STRING', mergeToken: '{{Order.BillToContact.FirstName}}', group: 'Related' },
    { apiName: 'BillToContact.Email', label: 'Bill To Contact > Email', type: 'EMAIL', mergeToken: '{{Order.BillToContact.Email}}', group: 'Related' },
  ],
  Case: [
    { apiName: 'CaseNumber', label: 'Case Number', type: 'STRING', mergeToken: '{{Case.CaseNumber}}', group: 'Direct' },
    { apiName: 'Subject', label: 'Subject', type: 'STRING', mergeToken: '{{Case.Subject}}', group: 'Direct' },
    { apiName: 'Status', label: 'Status', type: 'PICKLIST', mergeToken: '{{Case.Status}}', group: 'Direct' },
    { apiName: 'Priority', label: 'Priority', type: 'PICKLIST', mergeToken: '{{Case.Priority}}', group: 'Direct' },
    { apiName: 'Contact.FirstName', label: 'Contact > First Name', type: 'STRING', mergeToken: '{{Case.Contact.FirstName}}', group: 'Related' },
    { apiName: 'Contact.Email', label: 'Contact > Email', type: 'EMAIL', mergeToken: '{{Case.Contact.Email}}', group: 'Related' },
    { apiName: 'Account.Name', label: 'Account > Account Name', type: 'STRING', mergeToken: '{{Case.Account.Name}}', group: 'Related' },
  ],
  Account: [
    { apiName: 'Name', label: 'Account Name', type: 'STRING', mergeToken: '{{Account.Name}}', group: 'Direct' },
    { apiName: 'AccountNumber', label: 'Account Number', type: 'STRING', mergeToken: '{{Account.AccountNumber}}', group: 'Direct' },
    { apiName: 'Website', label: 'Website', type: 'URL', mergeToken: '{{Account.Website}}', group: 'Direct' },
    { apiName: 'Owner.Name', label: 'Owner > Full Name', type: 'STRING', mergeToken: '{{Account.Owner.Name}}', group: 'Related' },
  ],
  Lead: [
    { apiName: 'FirstName', label: 'First Name', type: 'STRING', mergeToken: '{{Lead.FirstName}}', group: 'Direct' },
    { apiName: 'LastName', label: 'Last Name', type: 'STRING', mergeToken: '{{Lead.LastName}}', group: 'Direct' },
    { apiName: 'Company', label: 'Company', type: 'STRING', mergeToken: '{{Lead.Company}}', group: 'Direct' },
    { apiName: 'Email', label: 'Email', type: 'EMAIL', mergeToken: '{{Lead.Email}}', group: 'Direct' },
    { apiName: 'Status', label: 'Lead Status', type: 'PICKLIST', mergeToken: '{{Lead.Status}}', group: 'Direct' },
  ],
  Opportunity: [
    { apiName: 'Name', label: 'Opportunity Name', type: 'STRING', mergeToken: '{{Opportunity.Name}}', group: 'Direct' },
    { apiName: 'StageName', label: 'Stage', type: 'PICKLIST', mergeToken: '{{Opportunity.StageName}}', group: 'Direct' },
    { apiName: 'Amount', label: 'Amount', type: 'CURRENCY', mergeToken: '{{Opportunity.Amount}}', group: 'Direct' },
    { apiName: 'CloseDate', label: 'Close Date', type: 'DATE', mergeToken: '{{Opportunity.CloseDate}}', group: 'Direct' },
    { apiName: 'Account.Name', label: 'Account > Account Name', type: 'STRING', mergeToken: '{{Opportunity.Account.Name}}', group: 'Related' },
  ],
  User: [
    { apiName: 'FirstName', label: 'First Name', type: 'STRING', mergeToken: '{{User.FirstName}}', group: 'Direct' },
    { apiName: 'LastName', label: 'Last Name', type: 'STRING', mergeToken: '{{User.LastName}}', group: 'Direct' },
    { apiName: 'Email', label: 'Email', type: 'EMAIL', mergeToken: '{{User.Email}}', group: 'Direct' },
  ],
  GiftTransaction: [
    { apiName: 'Name', label: 'Transaction Name', type: 'STRING', mergeToken: '{{GiftTransaction.Name}}', group: 'Direct' },
    { apiName: 'CurrentAmount', label: 'Amount', type: 'CURRENCY', mergeToken: '{{GiftTransaction.CurrentAmount}}', group: 'Direct' },
    { apiName: 'TransactionDate', label: 'Transaction Date', type: 'DATE', mergeToken: '{{GiftTransaction.TransactionDate}}', group: 'Direct' },
    { apiName: 'Status', label: 'Status', type: 'PICKLIST', mergeToken: '{{GiftTransaction.Status}}', group: 'Direct' },
    { apiName: 'Donor.Name', label: 'Donor > Name', type: 'STRING', mergeToken: '{{GiftTransaction.Donor.Name}}', group: 'Related' },
    { apiName: 'Donor.PersonEmail', label: 'Donor > Email', type: 'EMAIL', mergeToken: '{{GiftTransaction.Donor.PersonEmail}}', group: 'Related' },
  ],
  npe01__OppPayment__c: [
    { apiName: 'Name', label: 'Payment Number', type: 'STRING', mergeToken: '{{npe01__OppPayment__c.Name}}', group: 'Direct' },
    { apiName: 'npe01__Payment_Amount__c', label: 'Payment Amount', type: 'CURRENCY', mergeToken: '{{npe01__OppPayment__c.npe01__Payment_Amount__c}}', group: 'Direct' },
    { apiName: 'npe01__Payment_Date__c', label: 'Payment Date', type: 'DATE', mergeToken: '{{npe01__OppPayment__c.npe01__Payment_Date__c}}', group: 'Direct' },
    { apiName: 'npe01__Paid__c', label: 'Paid', type: 'BOOLEAN', mergeToken: '{{npe01__OppPayment__c.npe01__Paid__c}}', group: 'Direct' },
    { apiName: 'npe01__Opportunity__r.npsp__Primary_Contact__r.Email', label: 'Opportunity > Primary Contact > Email', type: 'EMAIL', mergeToken: '{{npe01__OppPayment__c.npe01__Opportunity__r.npsp__Primary_Contact__r.Email}}', group: 'Related' },
  ],
  Placement__c: [
    { apiName: 'Name', label: 'Placement Name', type: 'STRING', mergeToken: '{{Placement__c.Name}}', group: 'Direct' },
    { apiName: 'Status__c', label: 'Status', type: 'PICKLIST', mergeToken: '{{Placement__c.Status__c}}', group: 'Direct' },
    { apiName: 'End_Date__c', label: 'End Date', type: 'DATE', mergeToken: '{{Placement__c.End_Date__c}}', group: 'Direct' },
    { apiName: 'Candidate__r.FirstName', label: 'Candidate > First Name', type: 'STRING', mergeToken: '{{Placement__c.Candidate__r.FirstName}}', group: 'Related' },
    { apiName: 'Candidate__r.Email', label: 'Candidate > Email', type: 'EMAIL', mergeToken: '{{Placement__c.Candidate__r.Email}}', group: 'Related' },
  ],
  CampaignMember: [
    { apiName: 'Email', label: 'Email', type: 'EMAIL', mergeToken: '{{CampaignMember.Email}}', group: 'Direct' },
    { apiName: 'FirstName', label: 'First Name', type: 'STRING', mergeToken: '{{CampaignMember.FirstName}}', group: 'Direct' },
    { apiName: 'Status', label: 'Member Status', type: 'PICKLIST', mergeToken: '{{CampaignMember.Status}}', group: 'Direct' },
    { apiName: 'CampaignId', label: 'Campaign ID', type: 'REFERENCE', mergeToken: '{{CampaignMember.CampaignId}}', group: 'Direct' },
  ],
};

const MOCK_RECORDS: Record<string, Array<RecordSearchOption & { values: Record<string, string> }>> = {
  Contact: [
    {
      id: '003DEMO00000001',
      label: 'Ada Lovelace',
      subtitle: 'ada@acme.example',
      values: {
        'Contact.FirstName': 'Ada',
        'Contact.LastName': 'Lovelace',
        'Contact.Email': 'ada@acme.example',
        'Contact.Title': 'VP Engineering',
        'Contact.Account.Name': 'Acme Industries',
        'Contact.Owner.Name': 'Sam Rivera',
      },
    },
    {
      id: '003DEMO00000002',
      label: 'Grace Hopper',
      subtitle: 'grace@northwind.example',
      values: {
        'Contact.FirstName': 'Grace',
        'Contact.LastName': 'Hopper',
        'Contact.Email': 'grace@northwind.example',
        'Contact.Account.Name': 'Northwind Traders',
      },
    },
  ],
  Order: [
    {
      id: '801DEMO00000001',
      label: '00001042',
      subtitle: 'Activated',
      values: {
        'Order.OrderNumber': '00001042',
        'Order.EffectiveDate': '2026-12-14',
        'Order.TotalAmount': '249.00',
        'Order.Account.Name': 'Acme Industries',
        'Order.BillToContact.FirstName': 'Ada',
        'Order.BillToContact.Email': 'ada@acme.example',
      },
    },
  ],
  Case: [
    {
      id: '500DEMO00000001',
      label: '00001824',
      subtitle: 'Shipping address update',
      values: {
        'Case.CaseNumber': '00001824',
        'Case.Subject': 'Shipping address update',
        'Case.Status': 'Working',
        'Case.Priority': 'High',
        'Case.Contact.FirstName': 'Ada',
        'Case.Account.Name': 'Acme Industries',
      },
    },
  ],
  Account: [
    {
      id: '001DEMO00000001',
      label: 'Acme Industries',
      subtitle: 'acme.example',
      values: {
        'Account.Name': 'Acme Industries',
        'Account.AccountNumber': 'AC-9041',
        'Account.Website': 'https://acme.example',
      },
    },
  ],
};

function seedStandaloneTemplates(): TemplateRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TemplateRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  const initial: TemplateRecord[] = STARTER_PRESETS.slice(0, 3).map((preset, idx) => {
    const doc = preset.document();
    const html = compileEmailHtml(doc, { preheader: preset.preheader });
    const text = compileEmailText(doc);
    const variables = extractVariables(preset.subject, preset.preheader, html, text);
    return {
      id: `a00DEMO00000000${idx + 1}`,
      name: preset.name,
      slug: preset.slug,
      subject: preset.subject,
      preheader: preset.preheader,
      targetObject: preset.targetObject,
      designJson: JSON.stringify(doc),
      html,
      text,
      variables,
      syncStatus: idx === 0 ? 'Synced' : 'Local',
      lastSyncedAt: idx === 0 ? new Date().toISOString() : undefined,
      lastModifiedDate: new Date().toISOString(),
    };
  });
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // ignore
  }
  return initial;
}

const DRAFTS_KEY = 'fm:demo-drafts';
interface DemoCopies {
  draft: TemplateContent | null;
  versions: (TemplateVersion & { content: TemplateContent })[];
}
function demoCopies(): Record<string, DemoCopies> {
  try {
    return JSON.parse(window.localStorage.getItem(DRAFTS_KEY) || '{}') as Record<string, DemoCopies>;
  } catch {
    return {};
  }
}
function saveDemoCopies(id: string, change: (copies: DemoCopies) => DemoCopies): void {
  const all = demoCopies();
  try {
    window.localStorage.setItem(
      DRAFTS_KEY,
      JSON.stringify({ ...all, [id]: change(all[id] ?? { draft: null, versions: [] }) }),
    );
  } catch {
    // ignore
  }
}

function saveStandaloneTemplates(list: TemplateRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

const BRAND_STORAGE_KEY = 'fm:demo-brand';
const PENDING_AUTOMATION_KEY = 'fm:demo-pending-automation';

const DEMO_ORG_NAME = 'Acme Industries';
const DEMO_ORG_ADDRESS = '548 Market St, San Francisco, CA 94104';

const MOCK_ACTIVITY_INITIAL: Activity[] = [
  {
    id: 'act_demo_1',
    recordId: '801DEMO00000001',
    recordLabel: 'Order #00001042',
    objectLabel: 'Order',
    slug: 'order-confirmation',
    emailId: 'em_01JFMORDER1042',
    at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    status: 'delivered',
    refreshable: false,
    retryable: false,
  },
  {
    id: 'act_demo_2',
    recordId: '003DEMO00000001',
    recordLabel: 'Ada Lovelace',
    objectLabel: 'Contact',
    slug: 'welcome-onboarding',
    emailId: 'em_01JFMWELCOME01',
    at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    status: 'queued',
    refreshable: true,
    retryable: false,
  },
  {
    id: 'act_demo_3',
    recordId: '500DEMO00000001',
    recordLabel: '00001824 — Shipping address update',
    objectLabel: 'Case',
    slug: 'case-status-update',
    emailId: 'em_01JFMCASE1824',
    at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    status: 'retryable',
    error: 'Temporary mailbox deferral — safe to retry',
    refreshable: false,
    retryable: true,
  },
];

let demoHealth: HealthInfo = {
  alerts: { me: true, others: [] },
  weekly: { me: false, others: [] },
  keepContent: false,
  sync: { scheduled: true, nextFireTime: null },
  week: { total7d: 8, issues7d: 1, queued7d: 1, delivered7d: 6 },
  reasons: [],
  tracking: { ready: false, canSetUp: true, sites: [{ id: 'site', label: 'Customer help', chosen: false }] },
};
let demoAudiences: SavedAudience[] = [];
const DEMO_SF_TEMPLATES: (SalesforceTemplateOption & TemplateSource)[] = [
  {
    id: 'demo1',
    name: 'Renewal reminder',
    subject: 'Your plan renews soon, {!Contact.FirstName}',
    kind: 'Classic',
    html: '<p>Hello {!Contact.FirstName},</p><p>Your plan for {!Account.Name} renews next month.</p>',
  },
  { id: 'demo2', name: 'Thank you', subject: 'Thank you, {{{Recipient.FirstName}}}', kind: 'Lightning', text: 'Hello {{{Recipient.FirstName}}},\n\nThank you.' },
];

let standaloneActivities: Activity[] = MOCK_ACTIVITY_INITIAL.map((a) => ({ ...a }));

export interface Brand {
  company: string;
  logo: string;
  color: string;
  footer: string;
  defaultSender?: string;
  taxId?: string;
  pendingAutomation?: string;
}

export interface FlowState {
  status: string;
  name: string;
  version?: number;
  versionId?: string;
  modified?: string;
}
export type FlowOperation = 'inspect' | 'create' | 'activate' | 'deactivate';

export interface Activity {
  id: string;
  recordId: string;
  slug?: string;
  at: string;
  status: string;
  error?: string;
  refreshable: boolean;
  retryable: boolean;
  emailId?: string;
  objectLabel?: string;
  recordLabel?: string;
}
export interface SequencePlan {
  source:string; audience:'Lead'|'Contact'; run:string; segment:string; first:string; alternate:string|null;
  followup:string|null; last:string|null; footer:string; unsubscribe:string; callTask:boolean; jobUrl?:string;
}
export interface SequenceReview { review:string;scanned:number;eligible:number;next?:string;variantB:number;sender:string }
export interface SequenceReport { runName:string;variant:string;outcome:string;reason?:string;members:number;accepted:number;upcoming?:string }
export interface Broadcast {
 id:string;state:string;reason?:string;review:string;pending:number;accepted:number;
 plan:{tracking?:boolean;run:string;mode:string;sender:string;source:string;audience:string;first:string;footer:string;segment?:string;jobUrl?:string;eligible:number;scanned:number};
 sample:{Person__c:string}[];runs?:{Id:string;Run__c:string;State__c:string}[];
}
class SalesforceBridge {
  async health(): Promise<HealthInfo> {
    return this.isSalesforce ? this.callParent('HEALTH') : demoHealth;
  }
  async saveHealth(setting: HealthSetting, enabled: boolean): Promise<HealthInfo> {
    if (this.isSalesforce) return this.callParent('SAVE_HEALTH', { setting, enabled });
    demoHealth = {
      ...demoHealth,
      ...(setting === 'keepContent' ? { keepContent: enabled } : { [setting]: { ...demoHealth[setting], me: enabled } }),
    };
    return demoHealth;
  }
  async enableTracking(siteId: string): Promise<TrackingSetup> {
    if (this.isSalesforce) return this.callParent('ENABLE_TRACKING', { siteId }, 60000);
    demoHealth = { ...demoHealth, tracking: { ...demoHealth.tracking, ready: true } };
    return demoHealth.tracking;
  }
  async savedAudiences(): Promise<SavedAudience[]> {
    return this.isSalesforce ? this.callParent('SAVED_AUDIENCES') : demoAudiences;
  }
  async saveAudience(name: string, object: string, settings: string): Promise<SavedAudience[]> {
    if (this.isSalesforce) return this.callParent('SAVE_AUDIENCE', { name, object, settings });
    demoAudiences = [
      ...demoAudiences.filter((a) => a.name !== name || a.object !== object),
      { id: `demo-${name}-${object}`, name, object, settings, mine: true },
    ];
    return demoAudiences;
  }
  async removeAudience(id: string): Promise<SavedAudience[]> {
    if (this.isSalesforce) return this.callParent('REMOVE_AUDIENCE', { id });
    demoAudiences = demoAudiences.filter((a) => a.id !== id);
    return demoAudiences;
  }
  /** List views of this object, and ungrouped reports. */
  async searchSources(
    objectApiName: string,
    searchTerm: string,
  ): Promise<{ id: string; label: string; detail?: string }[]> {
    if (this.isSalesforce) return this.callParent('SEARCH_SOURCES', { objectApiName, searchTerm });
    return [
      { id: '00BDEMO00000001', label: 'Active customers', detail: 'List view' },
      { id: '00ODEMO00000001', label: 'Renewals this quarter', detail: 'Report, Sales' },
    ].filter((s) => s.label.toLowerCase().includes(searchTerm.toLowerCase()));
  }
  bulkRun(jobId: string, stop = false): Promise<BulkRunStatus> {
    return this.callParent('BULK_RUN', { jobId, stop });
  }
  async searchSalesforceTemplates(searchTerm: string): Promise<SalesforceTemplateOption[]> {
    if (this.isSalesforce) return this.callParent('SEARCH_SF_TEMPLATES', { searchTerm });
    return DEMO_SF_TEMPLATES.filter((t) => t.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }
  async readSalesforceTemplates(ids: string[]): Promise<TemplateSource[]> {
    if (this.isSalesforce) return this.callParent('READ_SF_TEMPLATES', { ids }, 60000);
    return DEMO_SF_TEMPLATES.filter((t) => ids.includes(t.id));
  }
  composeFromHome():Promise<boolean> {return this.callParent("HOME_COMPOSE",{},900000);}
  insights(filters: import("../state/insights").HomeQuery) {
    return this.callParent<import("../state/insights").Insights>("HOME_INSIGHTS", filters);
  }
  broadcast(operation:string,plan?:object,runId?:string,approval?:string):Promise<Broadcast>{
    return this.callParent('MARKETING',{operation,plan,runId,approval},60000);
  }
  unsubscribeServices():Promise<string[]> {return this.callParent('UNSUBSCRIBE_SERVICES');}
  prepareSequence(plan:SequencePlan,cursorId?:string,approval?:string):Promise<SequenceReview>{
    return this.callParent('PREPARE_SEQUENCE',{plan,cursorId,approval},60000);
  }
  reportSequence(source:string):Promise<SequenceReport[]>{
    return this.callParent('REPORT_SEQUENCE',{source});
  }
  stopSequence(source:string,run:string):Promise<number>{
    return this.callParent('STOP_SEQUENCE',{source,run});
  }
  async activity(): Promise<Activity[]> {
    if (this.isSalesforce) return this.callParent('ACTIVITY');
    return standaloneActivities.map((a) => ({ ...a }));
  }
  async exportIssues(): Promise<Activity[]> {
    if (this.isSalesforce) return this.callParent('EXPORT_ISSUES', {}, 60000);
    return standaloneActivities.filter(
      (a) => Boolean(a.error) || /bounce|failed|complaint|retryable|reject/i.test(a.status),
    );
  }
  async refreshActivity({ id, recordId }: Activity): Promise<string> {
    if (this.isSalesforce) return this.callParent('REFRESH_ACTIVITY', { id, recordId });
    standaloneActivities = standaloneActivities.map((a) =>
      a.id === id ? { ...a, status: 'delivered', refreshable: false } : a
    );
    return 'Delivered';
  }
  async retryActivity(id: string, confirmed: boolean): Promise<string> {
    if (this.isSalesforce) return this.callParent('RETRY_ACTIVITY', { id, confirmed }, 60000);
    standaloneActivities = standaloneActivities.map((a) =>
      a.id === id ? { ...a, status: 'queued', error: undefined, retryable: false, refreshable: true } : a
    );
    return 'Queued';
  }
  async manageFlow(operation:FlowOperation, r:Recipe, sender:string, reviewed?:FlowState,keyKind?:string):Promise<FlowState> {
    const {slug,name,object,recipient,timing,field,value,dateField,days,cadence,caseReplyTo,tracking}=r;
    return this.callParent('MANAGE_FLOW',{
      operation,keyKind,recipe:{slug,name,entity:object,recipient,timing,field,value,dateField,days,cadence,sender,caseReplyTo,tracking},
      confirmed:Boolean(reviewed), versionId:reviewed?.versionId, modified:reviewed?.modified
    },90000);
  }
  async getBrand(): Promise<Brand | null> {
    if (this.isSalesforce) return this.callParent('BRAND');
    try {
      const raw = localStorage.getItem(BRAND_STORAGE_KEY);
      const pendingAutomation = localStorage.getItem(PENDING_AUTOMATION_KEY) || '';
      if (raw) {
        const parsed = JSON.parse(raw) as Brand;
        return { ...parsed, pendingAutomation: parsed.pendingAutomation || pendingAutomation || undefined };
      }
      return {
        company: DEMO_ORG_NAME,
        logo: '',
        color: '#2563eb',
        footer: DEMO_ORG_ADDRESS,
        defaultSender: 'orders@acme.example',
        pendingAutomation: pendingAutomation || undefined,
      };
    } catch {
      return null;
    }
  }
  async saveBrand(brand: Brand): Promise<void> {
    const payload = {
      company: brand.company,
      logo: brand.logo,
      color: brand.color,
      footer: brand.footer,
      defaultSender: brand.defaultSender || '',
      taxId: brand.taxId || '',
    };
    if (this.isSalesforce) return this.callParent('SAVE_BRAND', payload);
    try {
      localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }
  async savePendingAutomation(pendingJson: string): Promise<void> {
    if (this.isSalesforce) return this.callParent('SAVE_PENDING_AUTOMATION', { pendingJson });
    try {
      if (pendingJson) {
        localStorage.setItem(PENDING_AUTOMATION_KEY, pendingJson);
      } else {
        localStorage.removeItem(PENDING_AUTOMATION_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  async saveDefaultSender(sender: string): Promise<void> {
    if (this.isSalesforce) return this.callParent('SAVE_DEFAULT_SENDER', { sender });
    try {
      const current = (await this.getBrand()) || {
        company: DEMO_ORG_NAME,
        logo: '',
        color: '#2563eb',
        footer: DEMO_ORG_ADDRESS,
      };
      localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify({ ...current, defaultSender: sender }));
    } catch {
      // ignore storage errors
    }
  }
  async draft(brief:string):Promise<string> {
    if (!this.isSalesforce) throw new Error('Requires Salesforce');
    return this.callParent('DRAFT',{brief});
  }

  private readonly lexOrigin: string | null;
  private readonly channelToken: string;
  private readonly pending = new Map<string, PendingCall>();
  private reqCounter = 0;

  constructor() {
    const root = document.getElementById('root');
    const originAttr = root?.getAttribute('data-lex-origin')?.trim() || '';
    this.lexOrigin = originAttr.startsWith('https://') ? originAttr : null;

    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    this.channelToken = params.get('token') || '';

    if (this.lexOrigin) {
      window.addEventListener('message', this.onMessage);
    }
  }

  public get isSalesforce(): boolean {
    return Boolean(this.lexOrigin);
  }

  private onMessage = (event: MessageEvent): void => {
    if (!this.lexOrigin || event.origin !== this.lexOrigin) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.source !== 'fairmailer-lwc') return;
    if (this.channelToken && msg.token !== this.channelToken) return;

    const reqId = typeof msg.requestId === 'string' ? msg.requestId : '';
    const entry = this.pending.get(reqId);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    this.pending.delete(reqId);
    if (msg.ok) {
      entry.resolve(msg.data);
    } else {
      entry.reject(new Error(msg.error || 'Salesforce bridge request failed'));
    }
  };

  private callParent<T>(action: string, payload?: unknown, timeoutMs = 30000): Promise<T> {
    if (!this.lexOrigin) {
      return Promise.reject(new Error('Not running inside Salesforce'));
    }
    this.reqCounter += 1;
    const requestId = `req_${Date.now()}_${this.reqCounter}`;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Timed out waiting for Salesforce (${action})`));
      }, timeoutMs);
      this.pending.set(requestId, {
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      });
      window.parent.postMessage(
        {
          source: 'fairmailer-builder',
          token: this.channelToken,
          requestId,
          action,
          payload: payload ?? {},
        },
        this.lexOrigin!
      );
    });
  }

  public async bootstrap(): Promise<BootstrapPayload> {
    if (this.isSalesforce) {
      const data = await this.callParent<Omit<BootstrapPayload, 'isStandalone'>>('READY');
      return { ...data, isStandalone: false };
    }
    return {
      objects: MOCK_OBJECTS,
      templates: seedStandaloneTemplates(),
      userId: 'preview',
      currentUserEmail: 'admin@acme.example',
      isStandalone: true,
      orgName: DEMO_ORG_NAME,
      orgAddress: DEMO_ORG_ADDRESS,
      sampleRecord: {
        objectApiName: 'Contact',
        id: MOCK_RECORDS.Contact[0].id,
        label: MOCK_RECORDS.Contact[0].label,
        values: MOCK_RECORDS.Contact[0].values,
      },
      activitySummary: {
        total7d: 8,
        issues7d: 1,
        queued7d: 1,
        delivered7d: 6,
      },
    };
  }

  public async listTemplates(): Promise<TemplateRecord[]> {
    if (this.isSalesforce) {
      return this.callParent<TemplateRecord[]>('LIST_TEMPLATES');
    }
    return seedStandaloneTemplates();
  }

  public async searchObjects(searchTerm: string): Promise<SObjectOption[]> {
    if (this.isSalesforce) {
      return this.callParent<SObjectOption[]>('SEARCH_OBJECTS', { searchTerm });
    }
    const q = searchTerm.trim().toLowerCase();
    return MOCK_OBJECTS.filter(
      (o) => !q || o.apiName.toLowerCase().includes(q) || o.label.toLowerCase().includes(q),
    );
  }

  public async searchCampaigns(searchTerm: string): Promise<CampaignOption[]> {
    if (this.isSalesforce) {
      return this.callParent<CampaignOption[]>('SEARCH_CAMPAIGNS', { searchTerm });
    }
    const demo: CampaignOption[] = [
      { id: '701DEMO00000001', name: 'Annual Year-End Giving Appeal', status: 'In Progress', members: 420 },
      { id: '701DEMO00000002', name: 'Q1 Customer Webinar Follow-Up', status: 'Planned', members: 185 },
    ];
    const q = searchTerm.trim().toLowerCase();
    return demo.filter((c) => !q || c.name.toLowerCase().includes(q));
  }

  public async previewBulk(input: {
    options: string;
    objectApiName: string;
    emailFieldPath?: string;
    filterField?: string;
    filterOp?: string;
    filterValue?: string;
    maxRows?: number;
  }): Promise<BulkPreviewResult> {
    if (this.isSalesforce) {
      return this.callParent<BulkPreviewResult>('BULK_PREVIEW', input);
    }
    const fallbackPath =
      input.emailFieldPath ||
      (input.objectApiName === 'GiftTransaction'
        ? 'Donor.PersonEmail'
        : input.objectApiName === 'Placement__c'
          ? 'Candidate__r.Email'
          : input.objectApiName === 'npe01__OppPayment__c'
            ? 'npe01__Opportunity__r.npsp__Primary_Contact__r.Email'
            : 'Email');
    return {
      objectApiName: input.objectApiName,
      emailFieldPath: fallbackPath, review:'demo',
      optOutField:
        input.objectApiName === 'Placement__c'
          ? 'Candidate__r.HasOptedOutOfEmail'
          : input.objectApiName === 'GiftTransaction'
            ? 'Donor.PersonHasOptedOutOfEmail'
            : 'HasOptedOutOfEmail',
      scanned: 2,
      eligible: 2,
      skippedBlank: 0,
      sample: [
        { id: '003DEMO00000001', label: 'Ada Lovelace', email: 'ada@acme.example' },
        { id: '003DEMO00000002', label: 'Grace Hopper', email: 'grace@northwind.example' },
      ],
    };
  }

  public async dispatchBulk(input: {
    options: string; review: string;
    objectApiName: string;
    emailFieldPath: string;
    filterField?: string;
    filterOp?: string;
    filterValue?: string;
    staticVariables?: Record<string, string>;
    sender: string;
    templateSlug: string;
    runName: string;
    maxRows: number;
    attachPdf: boolean;
    tracking?: boolean;
    confirmed: boolean;
  }): Promise<BulkDispatchResult> {
    if (this.isSalesforce) {
      return this.callParent<BulkDispatchResult>('BULK_DISPATCH', input);
    }
    return {
      runName: input.runName,
      totalSubmitted: 2,
      accepted: 2,
      deferred: 0,
      failed: 0,
      skipped: 0,
    };
  }

  public async syncStatusesNow(): Promise<StatusSyncResult> {
    if (this.isSalesforce) {
      return this.callParent<StatusSyncResult>('SYNC_STATUS_NOW');
    }
    return { checked: 2, updated: 1, delivered: 1, bounced: 0 };
  }

  public async getSyncSchedule(): Promise<SyncScheduleInfo> {
    if (this.isSalesforce) {
      return this.callParent<SyncScheduleInfo>('SYNC_SCHEDULE_STATUS');
    }
    return { scheduled: false, nextFireTime: null };
  }

  public async scheduleHourlySync(): Promise<SyncScheduleInfo> {
    if (this.isSalesforce) {
      return this.callParent<SyncScheduleInfo>('SYNC_SCHEDULE_HOURLY');
    }
    return { scheduled: true, nextFireTime: new Date(Date.now() + 3600000).toISOString() };
  }

  public async stopHourlySync(): Promise<SyncScheduleInfo> {
    if (this.isSalesforce) {
      return this.callParent<SyncScheduleInfo>('SYNC_STOP_HOURLY');
    }
    return { scheduled: false, nextFireTime: null };
  }

  public async getObjectFields(objectApiName: string): Promise<MergeFieldOption[]> {
    if (!objectApiName) return [];
    if (this.isSalesforce) {
      return this.callParent<MergeFieldOption[]>('GET_OBJECT_FIELDS', { objectApiName });
    }
    return MOCK_FIELDS[objectApiName] || [];
  }

  public async searchRecords(
    objectApiName: string,
    searchTerm: string
  ): Promise<RecordSearchOption[]> {
    if (!objectApiName) return [];
    if (this.isSalesforce) {
      return this.callParent<RecordSearchOption[]>('SEARCH_RECORDS', {
        objectApiName,
        searchTerm,
      });
    }
    const list = MOCK_RECORDS[objectApiName] || [];
    const q = searchTerm.trim().toLowerCase();
    return list
      .filter(
        (r) =>
          !q ||
          r.label.toLowerCase().includes(q) ||
          (r.subtitle || '').toLowerCase().includes(q)
      )
      .map(({ id, label, subtitle }) => ({ id, label, subtitle }));
  }

  public async previewRecordVariables(
    recordId: string,
    variableNames: string[]
  ): Promise<Record<string, string>> {
    if (!recordId || variableNames.length === 0) return {};
    if (this.isSalesforce) {
      return this.callParent<Record<string, string>>('PREVIEW_RECORD_VARIABLES', {
        recordId,
        variableNames,
      });
    }
    for (const records of Object.values(MOCK_RECORDS)) {
      const match = records.find((r) => r.id === recordId);
      if (match) {
        const out: Record<string, string> = {};
        for (const v of variableNames) {
          if (match.values[v] !== undefined) out[v] = match.values[v];
        }
        return out;
      }
    }
    return {};
  }

  public async saveTemplate(input: SaveTemplateInput): Promise<TemplateRecord> {
    if (this.isSalesforce) {
      return this.callParent<TemplateRecord>('SAVE_TEMPLATE', input);
    }
    const list = seedStandaloneTemplates();
    const now = new Date().toISOString();
    const existingIdx = list.findIndex((t) => (input.id && t.id === input.id) || t.slug === input.slug);
    const current = list[existingIdx];
    const content: TemplateContent = {
      name: input.name,
      subject: input.subject,
      preheader: input.preheader,
      targetObject: input.targetObject,
      designJson: input.designJson,
    };
    if (input.draft && current && (current.released ?? true)) {
      saveDemoCopies(current.id!, (copies) => ({ ...copies, draft: content }));
      list[existingIdx] = { ...current, released: true, hasDraft: true };
      saveStandaloneTemplates(list);
      return list[existingIdx];
    }
    const saved: TemplateRecord = {
      released: !input.draft,
      hasDraft: false,
      id: input.id || (existingIdx >= 0 ? list[existingIdx].id : `a00DEMO${Date.now().toString(36)}`),
      name: input.name,
      slug: input.slug,
      subject: input.subject,
      preheader: input.preheader,
      targetObject: input.targetObject,
      designJson: input.designJson,
      html: input.html,
      text: input.text,
      variables: input.variables,
      syncStatus: input.syncToFairMailer ? 'Synced' : 'Local',
      lastSyncedAt: input.syncToFairMailer ? now : existingIdx >= 0 ? list[existingIdx].lastSyncedAt : undefined,
      lastSyncError: undefined,
      lastModifiedDate: now,
    };
    if (existingIdx >= 0) {
      list[existingIdx] = saved;
    } else {
      list.unshift(saved);
    }
    if (!input.draft)
      saveDemoCopies(saved.id!, ({ versions }) => ({
        draft: null,
        versions: [{ id: `v${Date.now()}`, savedAt: now, savedBy: 'You', content }, ...versions].slice(0, 20),
      }));
    saveStandaloneTemplates(list);
    return saved;
  }

  public async templateHistory(id: string): Promise<TemplateHistory> {
    if (this.isSalesforce) return this.callParent<TemplateHistory>('TEMPLATE_HISTORY', { id });
    return demoCopies()[id] ?? { draft: null, versions: [] };
  }

  public async readTemplateVersion(id: string): Promise<TemplateContent> {
    if (this.isSalesforce) return this.callParent<TemplateContent>('READ_TEMPLATE_VERSION', { id });
    const found = Object.values(demoCopies())
      .flatMap((copies) => copies.versions)
      .find((v) => v.id === id);
    if (!found) throw new Error('This version is no longer available.');
    return found.content;
  }

  public async discardTemplateDraft(id: string): Promise<TemplateRecord> {
    if (this.isSalesforce) return this.callParent<TemplateRecord>('DISCARD_TEMPLATE_DRAFT', { id });
    saveDemoCopies(id, (copies) => ({ ...copies, draft: null }));
    const list = seedStandaloneTemplates().map((t) => (t.id === id ? { ...t, hasDraft: false } : t));
    saveStandaloneTemplates(list);
    return list.find((t) => t.id === id)!;
  }

  public async deleteTemplate(
    recordId: string | undefined,
    slug: string,
    deleteRemote: boolean
  ): Promise<{ deleted: boolean }> {
    if (this.isSalesforce) {
      return this.callParent<{ deleted: boolean }>('DELETE_TEMPLATE', {
        recordId,
        slug,
        deleteRemote,
      });
    }
    const list = seedStandaloneTemplates().filter((t) => t.id !== recordId && t.slug !== slug);
    saveStandaloneTemplates(list);
    return { deleted: true };
  }

  public async importRemoteTemplates(): Promise<ImportRemoteResult> {
    if (this.isSalesforce) {
      return this.callParent<ImportRemoteResult>('IMPORT_REMOTE_TEMPLATES');
    }
    const templates = seedStandaloneTemplates();
    return { importedCount: 0, totalRemote: templates.length, templates };
  }

  public async sendTestEmail(input: SendTestEmailInput): Promise<SendTestEmailResult> {
    if (this.isSalesforce) {
      return this.callParent<SendTestEmailResult>('SEND_TEST_EMAIL', input);
    }
    return {
      accepted: true,
      emailId: `em_demo_${Date.now().toString(36)}`,
    };
  }

  public openKeyDialog(): Promise<boolean> {
    return this.callParent<boolean>('OPEN_KEY_DIALOG', {}, 600000);
  }

  public async checkConnection(): Promise<ConnectionInfo> {
    if (this.isSalesforce) {
      return this.callParent<ConnectionInfo>('CHECK_CONNECTION');
    }
    return {
      connected: true,
      keyScope: 'manage', keyKind: 'test', domainsChecked: true, plan: 'Indie',
      remaining: 14820,
      limit: 15000,
      domains: [
        { domain: 'acme.example', status: 'verified' },
        { domain: 'fairmailer.com', status: 'verified' },
      ],
    };
  }

  public toast(variant: 'success' | 'error' | 'info' | 'warning', title: string, message: string): void {
    if (this.isSalesforce) {
      void this.callParent('TOAST', { variant, title, message }).catch(() => {});
    }
  }
}

export const salesforceBridge = new SalesforceBridge();
