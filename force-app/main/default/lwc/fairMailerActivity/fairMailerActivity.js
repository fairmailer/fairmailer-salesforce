import { api, LightningElement } from 'lwc';
import load from '@salesforce/apex/FairMailerActivity.load';
import trackedCompose from '@salesforce/apex/FairMailerHome.trackedCompose';
import compose from '@salesforce/apex/FairMailerActivity.compose';
import refreshStatus from '@salesforce/apex/FairMailerActivity.refreshStatus';
import saveDefaultSender from '@salesforce/apex/FairMailerDesign.saveDefaultSender';

const option = (label, value) => ({ label, value });
const DONE = ['sent', 'delivered', 'opened', 'clicked'];
const FAILED = ['failed', 'retryable', 'bounced', 'complained', 'rejected', 'suppressed'];
const WORDS = { failed: 'Not sent', retryable: 'Not sent. You can try again.', complained: 'Marked as spam' };
const hidden = () => ({ files: false, scheduledAt: false, log: false, cc: false });
const MAX_FILES = 5;
const MAX_BYTES = 1572864;
const size = (bytes) => (bytes < 1000000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1000000).toFixed(1)} MB`);
const addresses = (text) => (text || '').split(/[,;\s]+/).filter(Boolean);
const hasWords = (html) => Boolean((html || '').replace(/<[^>]*>|&nbsp;|\s/g, ''));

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
  tracking: false,
  sender: '',
  caseReplyTo: '',
  subject: '',
  cc: '',
  htmlBody: '',
  templateSlug: '',
  scheduledAt: '',
  files: [],
  logRecordId: '',
  includeItems: false,
  attachPdf: false,
});
export default class FairMailerActivity extends LightningElement {
  @api allowTracking = false;
  eventToken;
  source;
  busy = false;
  notice = '';
  failed = false;
  openId;
  shown = hidden();
  startBody = '';
  logEntity = 'Opportunity';
  formats = ['bold', 'italic', 'underline', 'list', 'link', 'clean'];
  hideLabel = false;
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
    return (this.data?.files || []).map(({ ContentDocument: d }) => ({
      id: d.LatestPublishedVersionId,
      name: d.FileExtension ? `${d.Title}.${d.FileExtension}` : d.Title,
      size: size(d.ContentSize),
      bytes: d.ContentSize,
      checked: this.draft.files.includes(d.LatestPublishedVersionId),
    }));
  }
  get fileProblem() {
    const chosen = this.files.filter((f) => f.checked);
    if (chosen.length + (this.draft.attachPdf ? 1 : 0) > MAX_FILES) return 'Attach up to 5 files.';
    return chosen.reduce((sum, f) => sum + f.bytes, 0) > MAX_BYTES ? 'These files are over 1.5 MB together. Remove one.' : '';
  }
  get fileNote() {
    return this.fileProblem || 'Up to 5 files, 1.5 MB together.';
  }
  get fileNoteClass() {
    return this.fileProblem ? 'hint is-bad' : 'hint';
  }
  /** Contacts on this deal or account. The first pick is the recipient, the rest get a copy. */
  get people() {
    const to = this.draft.recipient.toLowerCase();
    const copies = addresses(this.draft.cc).map((a) => a.toLowerCase());
    return (this.data?.people || []).map((p) => {
      const email = p.email.toLowerCase();
      const on = email === to || copies.includes(email);
      return { ...p, label: p.role ? `${p.name}, ${p.role}` : p.name, pressed: String(on), on, look: on ? 'person is-on' : 'person' };
    });
  }
  get hasPeople() {
    return this.people.length > 0;
  }
  get canAddEveryone() {
    return this.people.length > 1 && this.people.length <= 11 && this.people.some((p) => !p.on);
  }
  get showCc() {
    return this.shown.cc || Boolean(this.draft.cc);
  }
  get showTracking() {
    return this.allowTracking && !addresses(this.draft.cc).length;
  }
  get noSignature() {
    return this.data && !this.data.signature;
  }
  get logOptions() {
    return ['Opportunity', 'Account', 'Case']
      .filter((o) => o !== this.data?.entity)
      .map((o) => ({ ...option(o, o), selected: o === this.logEntity }));
  }
  get rows() {
    const names = new Map((this.data?.templates || []).map((t) => [t.Slug__c, t.Name]));
    return (this.data?.history || []).map((r) => {
      const { code, kind, text } = describe(r.Status__c);
      const canReuse = this.synced.some((t) => t.Slug__c === r.Template__c);
      const isOpen = r.Id === this.openId;
      return {
        ...r,
        label: r.Subject__c || names.get(r.Template__c) || r.Template__c || 'Direct email',
        kept: r.Body__c,
        status: text,
        scheduledFor: code === 'scheduled' ? r.Scheduled__c : null,
        dot: 'dot ' + kind,
        tone: kind === 'bad' ? 'status is-bad' : 'status',
        url: 'https://fairmailer.com/dashboard/emails?id=' + encodeURIComponent(r.EmailId__c),
        canReuse,
        noActions: !canReuse && !r.EmailId__c && !r.Body__c,
        isOpen,
        expanded: String(isOpen),
      };
    });
  }
  get hasRows() {
    return this.rows.length > 0;
  }
  get isCase() {
    return this.data?.entity === 'Case';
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
    return String(this.shown.files);
  }
  get logExpanded() {
    return String(this.shown.log);
  }
  get logLabel() {
    return this.shown.log ? 'Log on this record' : 'Log on another record';
  }
  get laterExpanded() {
    return String(this.shown.scheduledAt);
  }
  get fileLabel() {
    return this.shown.files ? 'Remove files' : 'Attach files';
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
    if (this.shown[field] && field === 'cc') this.focusNext = 'input[name="cc"]';
    this.patch(
      field === 'files' ? { files: [] } : field === 'log' ? { logRecordId: '' } : field === 'cc' ? { cc: '' } : { scheduledAt: '' },
    );
  }
  patch(change) {
    this.draft = { ...this.draft, ...change };
    if (addresses(this.draft.cc).length) this.draft.tracking = false;
    this.resetKey();
  }
  pickPerson(event) {
    const { email } = event.currentTarget.dataset;
    const same = (a) => a.toLowerCase() === email.toLowerCase();
    const copies = addresses(this.draft.cc);
    if (same(this.draft.recipient)) this.patch({ recipient: copies.shift() || '', cc: copies.join(', ') });
    else if (copies.some(same)) this.patch({ cc: copies.filter((a) => !same(a)).join(', ') });
    else if (!this.draft.recipient) this.patch({ recipient: email });
    else this.patch({ cc: [...copies, email].join(', ') });
  }
  addEveryone() {
    const all = [this.draft.recipient, ...addresses(this.draft.cc), ...this.people.map((p) => p.email)].filter(Boolean);
    const seen = new Set();
    const [recipient, ...copies] = all.filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
    this.patch({ recipient, cc: copies.join(', ') });
  }
  toggleFile(event) {
    const { id } = event.target.dataset;
    const others = this.draft.files.filter((f) => f !== id);
    this.patch({ files: event.target.checked ? [...others, id] : others });
  }
  async uploaded(event) {
    const added = event.detail.files.map((f) => f.contentVersionId).filter(Boolean);
    await this.reload();
    this.patch({ files: [...this.draft.files, ...added] });
  }
  changeLogEntity(event) {
    this.logEntity = event.target.value;
    this.patch({ logRecordId: '' });
  }
  changeLogRecord(event) {
    this.patch({ logRecordId: event.detail.recordId || '' });
  }
  /** The editor keeps its own text. Writing it back on each key would move the cursor. */
  changeBody(event) {
    if (event.target.value === this.draft.htmlBody) return;
    this.patch({ htmlBody: event.target.value });
  }
  start(event) {
    this.draft = {
      ...empty(),
      sender: this.data.defaultSender || '',
      recipient: this.data.recipient || '',
      templateSlug: event.currentTarget.dataset.slug || '',
    };
    this.startBody = this.data.signature ? `<p><br></p><p><br></p>${this.data.signature}` : '';
    this.draft.htmlBody = this.startBody;
    this.logEntity = this.data.entity === 'Opportunity' ? 'Account' : 'Opportunity';
    this.shown = hidden();
    this.editing = true;
    const { recipient, sender, templateSlug } = this.draft;
    this.focusNext = !recipient
      ? 'input[name="recipient"]'
      : !sender
        ? 'input[name="sender"]'
        : templateSlug
          ? 'select[name="templateSlug"]'
          : 'input[name="subject"]';
    this.resetKey();
  }
  resetKey() {
    this.confirmed = false;
    this.retry = false;
    this.say('');
    const bytes = new Uint32Array(4);
    window.crypto.getRandomValues(bytes);
    this.key = Array.from(bytes).join('-');
    const random = window.crypto.getRandomValues(new Uint8Array(32));
    this.eventToken = Array.from(random, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  change(event) {
    const field = event.target.name;
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    if (field === 'confirm') {
      this.confirmed = value;
      return;
    }
    this.patch(
      field === 'templateSlug'
        ? { templateSlug: value, subject: '', htmlBody: this.startBody, tracking: false, includeItems: false, attachPdf: false }
        : { [field]: value },
    );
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
    const { files, ...fields } = this.draft;
    const draft = { ...fields, fileVersionId: files.join(','), idempotencyKey: this.key };
    if (draft.templateSlug) draft.htmlBody = '';
    else if (!hasWords(draft.htmlBody) || draft.htmlBody === this.startBody) {
      this.say('Write a message first.', true);
      return;
    }
    if (this.fileProblem) {
      this.say(this.fileProblem, true);
      return;
    }
    if (this.shown.log && !draft.logRecordId) {
      this.say('Choose the record to log this email on.', true);
      return;
    }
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
      const r =
        draft.tracking && this.allowTracking
          ? await trackedCompose({ source, payload: JSON.stringify({ ...draft, eventToken: this.eventToken }) })
          : await compose({ source, payload: JSON.stringify(draft) });
      if (source !== this.source) return;
      this.retry = r.retryable;
      if (r.accepted || r.deferred) {
        this.editing = false;
        this.say(
          (r.deferred
            ? 'Email queued to send in the background.'
            : 'FairMailer accepted the email. Refresh its status to check delivery.') +
            (draft.logRecordId ? ' It is logged on the record you chose.' : '') +
            (r.logUnavailable ? ' Tracking could not be saved. Do not send it again.' : ''),
        );
        if (!this.data?.defaultSender && draft.sender)
          await saveDefaultSender({ sender: draft.sender }).catch(() => {});
        await this.reload();
        if (source === this.source)
          this.openId = this.data?.history?.find((h) => r.emailId && h.EmailId__c === r.emailId)?.Id;
      } else
        this.say(
          'Email not sent. ' + (r.code ? 'Error: ' + r.code : 'Check the sender and your access') + '. Review before retrying.',
          true,
        );
    } catch (error) {
      const message = error?.body?.message;
      if (source === this.source && /Cc address/.test(message || '')) this.say(message + '.', true);
      else if (source === this.source) {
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
