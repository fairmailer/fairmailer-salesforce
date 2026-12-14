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
  | FooterBlock;

export interface EmailDocument {
  version: 1;
  theme: EmailTheme;
  blocks: EmailBlock[];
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
  issue?: 'invalid' | 'access' | 'credential' | 'unavailable';
}

export interface BootstrapPayload {
  lexOrigin?: string;
  objects: SObjectOption[];
  templates: TemplateRecord[];
  userId?: string;
  currentUserEmail: string;
  isStandalone: boolean;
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
}

export interface SendTestEmailInput {
  delivery: 'test' | 'live';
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
