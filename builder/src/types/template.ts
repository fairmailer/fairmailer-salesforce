export type BlockType =
  | 'header'
  | 'heading'
  | 'text'
  | 'button'
  | 'image'
  | 'columns'
  | 'keyValue'
  | 'callout'
  | 'divider'
  | 'spacer'
  | 'html'
  | 'items'
  | 'footer';

export type TextAlign = 'left' | 'center' | 'right';
export type ColumnRatio = '50-50' | '33-67' | '67-33';
export type CalloutTone = 'info' | 'success' | 'warning' | 'code';

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EmailTheme {
  backdropColor: string;
  canvasColor: string;
  textColor: string;
  mutedColor: string;
  brandColor: string;
  fontFamily: string;
  contentWidth: number;
  borderRadius: number;
}

export interface BaseBlock {
  id: string;
  type: BlockType;
  padding: Padding;
  backgroundColor?: string;
}

export interface HeaderBlock extends BaseBlock {
  type: 'header';
  brandName: string;
  logoUrl: string;
  logoWidth: number;
  badgeText: string;
  align: TextAlign;
  textColor: string;
}

export interface HeadingBlock extends BaseBlock {
  type: 'heading';
  level: 1 | 2 | 3;
  text: string;
  align: TextAlign;
  color: string;
}

export interface TextBlock extends BaseBlock {
  type: 'text';
  text: string;
  align: TextAlign;
  fontSize: number;
  lineHeight: number;
  color: string;
}

export interface ButtonBlock extends BaseBlock {
  type: 'button';
  label: string;
  url: string;
  align: TextAlign;
  buttonColor: string;
  textColor: string;
  borderRadius: number;
  fullWidth: boolean;
}

export interface ImageBlock extends BaseBlock {
  type: 'image';
  src: string;
  alt: string;
  href: string;
  width: number;
  align: TextAlign;
  borderRadius: number;
}

export interface KeyValueRow {
  id: string;
  label: string;
  value: string;
  emphasize?: boolean;
}

export interface KeyValueBlock extends BaseBlock {
  type: 'keyValue';
  title: string;
  rows: KeyValueRow[];
  borderColor: string;
  surfaceColor: string;
}

export interface CalloutBlock extends BaseBlock {
  type: 'callout';
  tone: CalloutTone;
  title: string;
  body: string;
  align: TextAlign;
}

export interface DividerBlock extends BaseBlock {
  type: 'divider';
  color: string;
  thickness: number;
}

export interface SpacerBlock extends BaseBlock {
  type: 'spacer';
  height: number;
}

export interface HtmlBlock extends BaseBlock {
  type: 'html';
  html: string;
}

export interface FooterBlock extends BaseBlock {
  type: 'footer';
  companyName: string;
  address: string;
  note: string;
  linkLabel: string;
  linkUrl: string;
  align: TextAlign;
  color: string;
}

/** The products on an Order, Quote or Opportunity. FairMailer fills in the rows when it sends. */
export interface ItemsBlock extends BaseBlock {
  type: 'items';
}

export type ColumnChildBlock =
  | HeadingBlock
  | TextBlock
  | ButtonBlock
  | ImageBlock
  | KeyValueBlock
  | CalloutBlock
  | DividerBlock
  | SpacerBlock;

export interface ColumnsBlock extends BaseBlock {
  type: 'columns';
  ratio: ColumnRatio;
  gap: number;
  leftBlocks: ColumnChildBlock[];
  rightBlocks: ColumnChildBlock[];
}

export type EmailBlock =
  | HeaderBlock
  | HeadingBlock
  | TextBlock
  | ButtonBlock
  | ImageBlock
  | ColumnsBlock
  | KeyValueBlock
  | CalloutBlock
  | DividerBlock
  | SpacerBlock
  | HtmlBlock
  | ItemsBlock
  | FooterBlock;

export interface EmailDocument {
  version: 1;
  theme: EmailTheme;
  blocks: EmailBlock[];
  /** What to send when a Salesforce field is empty, by field path. */
  fields?: Record<string, FieldRule>;
  /** Present when someone wrote their own plain text. */
  customText?: string;
}

export interface FieldRule {
  fallback?: string;
  /** Without a value, the email is not sent. */
  required?: boolean;
}

export type SyncStatus = 'Local' | 'Synced' | 'Error';

export interface TemplateRecord {
  id?: string;
  name: string;
  slug: string;
  subject: string;
  preheader: string;
  targetObject: string;
  designJson: string;
  html: string;
  text: string;
  variables: string[];
  syncStatus: SyncStatus;
  lastSyncedAt?: string;
  lastSyncError?: string;
  lastModifiedDate?: string;
  /** Published or saved for sending, so edits are kept apart until the next publish. */
  released?: boolean;
  hasDraft?: boolean;
  /** Set when FairMailer refused the new version and the published one stayed. */
  publishError?: string;
}

export interface TemplateContent {
  name: string;
  subject: string;
  preheader: string;
  targetObject: string;
  designJson: string;
}
export interface TemplateVersion {
  id: string;
  savedAt: string;
  savedBy: string;
}
export interface TemplateHistory {
  draft: TemplateContent | null;
  versions: TemplateVersion[];
}

export interface SObjectOption {
  apiName: string;
  label: string;
  isCustom: boolean;
}

export interface MergeFieldOption {
  apiName: string;
  label: string;
  type: string;
  mergeToken: string;
  group: 'Direct' | 'Related';
}

export interface RecordSearchOption {
  id: string;
  label: string;
  subtitle?: string;
}

export interface DomainInfo {
  domain: string;
  status: string;
}

export interface ConnectionInfo {
  connected: boolean;
  plan?: string;
  remaining?: number;
  limit?: number;
  domains: DomainInfo[];
  error?: string;
  needsManageScope?: boolean;
  keyKind?: string;
  keyScope?: string;
  domainsChecked?: boolean;
  statusCode?: number;
  issue?: 'invalid' | 'wrong_app' | 'plan' | 'access' | 'credential' | 'unavailable';
  /** Setup page that gives this user access to the saved key. Present only while they lack it. */
  accessUrl?: string | null;
}

export interface SampleRecordPayload {
  objectApiName: string;
  id: string;
  label: string;
  values: Record<string, string>;
}

export interface ActivitySummary {
  total7d: number;
  issues7d: number;
  queued7d: number;
  delivered7d: number;
}

export interface OrgProfile {
  primary: 'nonprofit_npsp' | 'nonprofit_cloud' | 'staffing_ats' | 'b2b';
  hasNpsp: boolean;
  hasAgentforceNonprofit: boolean;
  hasStaffingAts: boolean;
  tags: string[];
}

export interface BulkPreviewRow {
  statement?:string;
  id: string;
  label: string;
  email: string;
}

export interface BulkPreviewResult {
  review: string;
  objectApiName: string;
  emailFieldPath: string;
  optOutField?: string | null;
  scanned: number;
  eligible: number;
  skippedBlank: number;
  /** More than 2,000 records. The run is split and sent in the background. */
  background?: boolean;
  sample: BulkPreviewRow[];
}

export interface CampaignOption {
  id: string;
  name: string;
  status: string;
  members: number;
}

export interface BulkDispatchResult {
  runName: string;
  totalSubmitted: number;
  accepted: number;
  deferred: number;
  failed: number;
  skipped: number;
  jobId?: string;
}

export interface BulkRunStatus {
  state: string;
  done: number;
  total: number;
  errors: number;
}

export interface SavedAudience {
  id: string;
  name: string;
  object: string;
  settings: string;
  mine: boolean;
}

export interface TrackingSetup {
  ready: boolean;
  canSetUp: boolean;
  sites: { id: string; label: string; chosen: boolean }[];
}
export interface HealthInfo {
  alerts: { me: boolean; others: string[] };
  weekly: { me: boolean; others: string[] };
  keepContent: boolean;
  sync: SyncScheduleInfo;
  week: ActivitySummary;
  reasons: { code: string; count: number }[];
  tracking: TrackingSetup;
}
export type HealthSetting = 'alerts' | 'weekly' | 'keepContent';

export interface SalesforceTemplateOption {
  id: string;
  name: string;
  subject?: string;
  kind: string;
}
export interface TemplateSource {
  name: string;
  subject?: string;
  html?: string;
  text?: string;
  object?: string;
}

export interface StatusSyncResult {
  checked: number;
  updated: number;
  delivered: number;
  bounced: number;
}

export interface SyncScheduleInfo {
  scheduled: boolean;
  nextFireTime?: string | null;
}

export interface BootstrapPayload {
  home?: boolean;
  lexOrigin?: string;
  objects: SObjectOption[];
  orgProfile?: OrgProfile | null;
  templates: TemplateRecord[];
  userId?: string;
  currentUserEmail: string;
  isStandalone: boolean;
  orgName?: string;
  orgAddress?: string;
  sampleRecord?: SampleRecordPayload | null;
  activitySummary?: ActivitySummary;
}

export interface SaveTemplateInput {
  id?: string;
  name: string;
  slug: string;
  subject: string;
  preheader: string;
  targetObject: string;
  designJson: string;
  html: string;
  text: string;
  variables: string[];
  syncToFairMailer: boolean;
  fields?: Record<string, FieldRule>;
  /** Autosave. Never changes an email that is already in use. */
  draft?: boolean;
}

export interface SendTestEmailInput {
  tracking?: boolean;
  delivery: 'test' | 'live' | 'onboarding';
  confirmed: boolean;
  fromEmail: string;
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  templateSlug?: string;
  variables?: Record<string, string>;
}

export interface SendTestEmailResult {
  logUnavailable?: boolean;
  accepted: boolean;
  emailId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ImportRemoteResult {
  importedCount: number;
  totalRemote: number;
  templates: TemplateRecord[];
  error?: string;
}
