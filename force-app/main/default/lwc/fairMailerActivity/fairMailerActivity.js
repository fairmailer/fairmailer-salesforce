import { api, LightningElement } from 'lwc';
import load from '@salesforce/apex/FairMailerActivity.load';
import compose from '@salesforce/apex/FairMailerActivity.compose';
import refreshStatus from '@salesforce/apex/FairMailerActivity.refreshStatus';

const option = (label, value) => ({ label, value });
const empty = () => ({
  recipient: '',
  sender: '',
  subject: '',
  textBody: '',
  templateSlug: '',
  scheduledAt: '',
  fileVersionId: '',
  includeItems: false,
  attachPdf: false,
});
export default class FairMailerActivity extends LightningElement {
  source;
  busy = false;
  notice = '';
  editing = false;
  confirmed = false;
  retry = false;
  draft = empty();
  data;
  key;
  @api get recordId() {
    return this.source;
  }
  set recordId(value) {
    if (value === this.source) return;
    this.source = value;
    this.data = null;
    this.editing = false;
    this.draft = empty();
    this.notice = '';
    if (value) this.reload();
  }
  async reload() {
    const source = this.source;
    this.busy = true;
    try {
      const data = await load({ source });
      if (source === this.source) this.data = data;
    } catch {
      if (source === this.source)
        this.notice = 'Cannot load activity. Check record and FairMailer permissions.';
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
  get templates() {
    return [
      option('Write a message', ''),
      ...(this.data?.templates || [])
        .filter((t) => t.Sync_Status__c === 'Synced')
        .map((t) => option(t.Name, t.Slug__c)),
    ];
  }
  get files() {
    return [
      option('No attachment', ''),
      ...(this.data?.files || []).map((x) =>
        option(x.ContentDocument.Title, x.ContentDocument.LatestPublishedVersionId),
      ),
    ];
  }
  get rows() {
    return (this.data?.history || []).map((r) => ({
      ...r,
      label: r.Template__c || 'Direct email',
      url: 'https://fairmailer.com/dashboard/emails?id=' + encodeURIComponent(r.EmailId__c),
      canReuse: this.templates.some((t) => t.value === r.Template__c),
    }));
  }
  get hasRows() {
    return this.rows.length > 0;
  }
  get supportsRows() {
    return ['Opportunity', 'Quote', 'Order'].includes(this.data?.entity);
  }
  get disabled() {
    return this.busy || !this.confirmed;
  }
  get button() {
    return this.retry ? 'Retry same request' : this.draft.scheduledAt ? 'Schedule email' : 'Send email';
  }
  start(event) {
    this.draft = {
      ...empty(),
      recipient: this.data.recipient || '',
      templateSlug: event.currentTarget.dataset.slug || '',
    };
    this.editing = true;
    this.resetKey();
  }
  resetKey() {
    this.confirmed = false;
    this.retry = false;
    this.notice = '';
    const bytes = new Uint32Array(4);
    window.crypto.getRandomValues(bytes);
    this.key = Array.from(bytes).join('-');
  }
  change(event) {
    const field = event.target.name;
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    if (field === 'confirm') {
      this.confirmed = value;
      return;
    }
    this.draft = { ...this.draft, [field]: value };
    if (field === 'templateSlug')
      this.draft = { ...this.draft, subject: '', textBody: '', includeItems: false, attachPdf: false };
    this.resetKey();
  }
  cancel() {
    this.editing = false;
    this.confirmed = false;
    this.notice = '';
  }
  async check(event) {
    const source = this.source;
    this.busy = true;
    try {
      const state = await refreshStatus({ source, activityId: event.currentTarget.dataset.id });
      if (source !== this.source) return;
      this.notice = 'Latest status · ' + state;
      await this.reload();
    } catch {
      if (source === this.source) this.notice = 'Check read access and log retention, then refresh again.';
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
  async submit() {
    if (
      this.disabled ||
      !Array.from(this.template.querySelectorAll('lightning-input, lightning-textarea'))
        .map((i) => i.reportValidity())
        .every(Boolean)
    )
      return;
    const source = this.source;
    const draft = { ...this.draft, idempotencyKey: this.key };
    if (draft.scheduledAt) {
      const delta = Date.parse(draft.scheduledAt) - Date.now();
      if (!(delta > 0 && delta <= 72 * 3600000)) {
        this.notice = 'Choose a time in the next 72 hours.';
        return;
      }
      draft.scheduledAt = new Date(draft.scheduledAt).toISOString();
    }
    this.busy = true;
    this.confirmed = false;
    try {
      const r = await compose({ source, payload: JSON.stringify(draft) });
      if (source !== this.source) return;
      this.retry = r.retryable;
      if (r.accepted || r.deferred) {
        this.editing = false;
        this.notice = r.deferred
          ? 'Deferred for background sending.'
          : 'Accepted · ' + r.emailId + ' · Refresh to check delivery.';
        await this.reload();
      } else
        this.notice =
          'Request failed · ' + (r.code || 'Check sender and access') + '. Review before retrying.';
    } catch {
      if (source === this.source) {
        this.retry = true;
        this.notice =
          'Result unknown. Check the delivery log first. Retry unchanged to reuse this request ID.';
      }
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
}
