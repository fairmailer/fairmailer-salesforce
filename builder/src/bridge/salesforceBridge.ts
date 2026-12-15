import { compileEmailHtml, compileEmailText, extractVariables } from '../compiler/compileEmail';
import { STARTER_PRESETS } from '../data/starters';
import type {
  BootstrapPayload,
  ConnectionInfo,
  ImportRemoteResult,
  MergeFieldOption,
  RecordSearchOption,
  SObjectOption,
  SaveTemplateInput,
  SendTestEmailInput,
  SendTestEmailResult,
  TemplateRecord,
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
  { apiName: 'User', label: 'User', isCustom: false },
];

const MOCK_FIELDS: Record<string, MergeFieldOption[]> = {
  Contact: [
    { apiName: 'FirstName', label: 'First Name', type: 'STRING', mergeToken: '{{Contact.FirstName}}', group: 'Direct' },
    { apiName: 'LastName', label: 'Last Name', type: 'STRING', mergeToken: '{{Contact.LastName}}', group: 'Direct' },
    { apiName: 'Email', label: 'Email', type: 'EMAIL', mergeToken: '{{Contact.Email}}', group: 'Direct' },
    { apiName: 'Title', label: 'Title', type: 'STRING', mergeToken: '{{Contact.Title}}', group: 'Direct' },
    { apiName: 'Phone', label: 'Phone', type: 'PHONE', mergeToken: '{{Contact.Phone}}', group: 'Direct' },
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

function saveStandaloneTemplates(list: TemplateRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export interface Brand { company: string; logo: string; color: string; footer: string }

class SalesforceBridge {
  async getBrand(): Promise<Brand|null> {
    if (this.isSalesforce) return this.callParent('BRAND');
    return JSON.parse(localStorage.getItem('fm:demo-brand') || 'null');
  }
  async saveBrand(brand:Brand): Promise<void> {
    if (this.isSalesforce) return this.callParent('SAVE_BRAND', brand);
    localStorage.setItem('fm:demo-brand',JSON.stringify(brand));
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
      userId: 'preview', currentUserEmail: 'admin@acme.example',
      isStandalone: true,
    };
  }

  public async listTemplates(): Promise<TemplateRecord[]> {
    if (this.isSalesforce) {
      return this.callParent<TemplateRecord[]>('LIST_TEMPLATES');
    }
    return seedStandaloneTemplates();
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
    const saved: TemplateRecord = {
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
    saveStandaloneTemplates(list);
    return saved;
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
