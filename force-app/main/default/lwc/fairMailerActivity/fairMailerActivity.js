import { api, LightningElement } from 'lwc';
import load from '@salesforce/apex/FairMailerActivity.load';
import compose from '@salesforce/apex/FairMailerActivity.compose';
import refreshStatus from '@salesforce/apex/FairMailerActivity.refreshStatus';

const option = (label, value) => ({ label, value });
const DONE = ['sent', 'delivered', 'opened', 'clicked'];
const FAILED = ['failed', 'retryable', 'bounced', 'complained', 'rejected', 'suppressed'];
const WORDS = { failed: 'Not sent', retryable: 'Not sent. You can try again.', complained: 'Marked as spam' };
const hidden = () => ({ fileVersionId: false, scheduledAt: false });

/** Stored statuses look like "delivered" or "Test · delivered". */
function describe(value) {
  const parts = (value || '').split(' · ');
  const code = parts.pop().toLowerCase();
  const word = WORDS[code] || code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, ' ');
  const kind = FAILED.includes(code) ? 'bad' : DONE.includes(code) ? 'done' : 'waiting';
  return { code, kind, text: (parts.length ? 'Test: ' : '') + (word || 'Status unknown') };
}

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
  failed = false;
  openId;
  shown = hidden();
  focusNext;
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
    this.shown = hidden();
    this.openId = null;
    this.say('');
    if (value) this.reload();
  }
  renderedCallback() {
    const target = this.focusNext && this.template.querySelector(this.focusNext);
    if (!target) return;
    this.focusNext = null;
    target.focus();
  }
  say(text, failed = false) {
    this.notice = text;
    this.failed = failed;
  }
  async reload() {
    const source = this.source;
    this.busy = true;
    try {
      const data = await load({ source });
      if (source === this.source) this.data = data;
    } catch {
      if (source === this.source)
        this.say('Emails could not load. Check your access to this record and to FairMailer.', true);
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
  get synced() {
    return (this.data?.templates || []).filter((t) => t.Sync_Status__c === 'Synced');
  }
  get templates() {
    return [
      option('Write a message', ''),
      ...this.synced.map((t) => option(t.Name, t.Slug__c)),
    ].map((o) => ({ ...o, selected: o.value === this.draft.templateSlug }));
  }
  get files() {
    const files = this.data?.files || [];
    return [
      option(files.length ? 'Choose a file' : 'No files on this record', ''),
      ...files.map((x) =>
        option(x.ContentDocument.Title, x.ContentDocument.LatestPublishedVersionId),
      ),
    ].map((o) => ({ ...o, selected: o.value === this.draft.fileVersionId }));
  }
  get rows() {
    const names = new Map((this.data?.templates || []).map((t) => [t.Slug__c, t.Name]));
    return (this.data?.history || []).map((r) => {
      const { code, kind, text } = describe(r.Status__c);
      const canReuse = this.synced.some((t) => t.Slug__c === r.Template__c);
      const isOpen = r.Id === this.openId;
      return {
        ...r,
        label: names.get(r.Template__c) || r.Template__c || 'Direct email',
        status: text,
        scheduledFor: code === 'scheduled' ? r.Scheduled__c : null,
        dot: 'dot ' + kind,
        tone: kind === 'bad' ? 'status is-bad' : 'status',
        url: 'https://fairmailer.com/dashboard/emails?id=' + encodeURIComponent(r.EmailId__c),
        canReuse,
        noActions: !canReuse && !r.EmailId__c,
        isOpen,
        expanded: String(isOpen),
      };
    });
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
  get busyText() {
    return String(this.busy);
  }
  get noticeClass() {
    return !this.notice ? 'notice is-empty' : this.failed ? 'notice is-bad' : 'notice';
  }
  get fileExpanded() {
    return String(this.shown.fileVersionId);
  }
  get laterExpanded() {
    return String(this.shown.scheduledAt);
  }
  get fileLabel() {
    return this.shown.fileVersionId ? 'Remove file' : 'Attach a file';
  }
  get laterLabel() {
    return this.shown.scheduledAt ? 'Send now instead' : 'Send later';
  }
  get button() {
    if (this.busy) return 'Sending…';
    return this.retry ? 'Retry same request' : this.shown.scheduledAt ? 'Schedule email' : 'Send email';
  }
  open(event) {
    const { id } = event.currentTarget.dataset;
    this.openId = this.openId === id ? null : id;
  }
  /** Hiding an option also clears it, so nothing unseen is sent. */
  toggle(event) {
    const { field } = event.currentTarget.dataset;
    this.shown = { ...this.shown, [field]: !this.shown[field] };
    if (this.draft[field]) {
      this.draft = { ...this.draft, [field]: '' };
      this.resetKey();
    }
  }
  start(event) {
    this.draft = {
      ...empty(),
      recipient: this.data.recipient || '',
      templateSlug: event.currentTarget.dataset.slug || '',
    };
    this.shown = hidden();
    this.editing = true;
    this.focusNext = this.draft.recipient ? 'input[name="sender"]' : 'input[name="recipient"]';
    this.resetKey();
  }
  resetKey() {
    this.confirmed = false;
    this.retry = false;
    this.say('');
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
    this.focusNext = '.new';
    this.say('');
  }
  async check(event) {
    const source = this.source;
    const activityId = event.currentTarget.dataset.id;
    this.busy = true;
    try {
      const state = await refreshStatus({ source, activityId });
      if (source !== this.source) return;
      this.say('Status updated: ' + describe(state).text);
      await this.reload();
    } catch {
      if (source === this.source)
        this.say('Status could not refresh. Check read access and log retention, then try again.', true);
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
  async submit() {
    if (
      this.disabled ||
      !Array.from(this.template.querySelectorAll('input, select, textarea, lightning-input')).every(
        (field) => field.reportValidity(),
      )
    )
      return;
    const source = this.source;
    const draft = { ...this.draft, idempotencyKey: this.key };
    if (draft.scheduledAt) {
      const delta = Date.parse(draft.scheduledAt) - Date.now();
      if (!(delta > 0 && delta <= 72 * 3600000)) {
        this.say('Choose a time in the next 72 hours.', true);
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
        this.say(
          r.deferred
            ? 'Email queued to send in the background.'
            : 'FairMailer accepted the email. Refresh its status to check delivery.',
        );
        await this.reload();
        if (source === this.source)
          this.openId = this.data?.history?.find((h) => r.emailId && h.EmailId__c === r.emailId)?.Id;
      } else
        this.say(
          'Email not sent. ' + (r.code ? 'Error: ' + r.code : 'Check the sender and your access') + '. Review before retrying.',
          true,
        );
    } catch {
      if (source === this.source) {
        this.retry = true;
        this.say(
          'Result unknown. Check the delivery log first. Retry unchanged to reuse this request ID.',
          true,
        );
      }
    } finally {
      if (source === this.source) this.busy = false;
    }
  }
}
