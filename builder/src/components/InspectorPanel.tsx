import { useId } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Bold, Copy, Plus, Trash2, X } from 'lucide-react';
import { fieldLabel } from '../data/fieldLabels';
import { nextBlockId } from '../data/starters';
import type { PanelTab } from '../state/review';
import type {
  CalloutTone,
  ColumnRatio,
  EmailBlock,
  EmailTheme,
  FieldRule,
  KeyValueRow,
  SObjectOption,
  TextAlign,
} from '../types/template';
import { blockLabel } from './BlocksPalette';
import { INBOX, type SelectedTarget } from './EmailCanvas';
import { FieldPicker } from './FieldPicker';
import { TokenField, useFields } from './TokenField';

const SWATCHES = [
  ['Blue', '#2563eb'],
  ['Navy', '#10264d'],
  ['Teal', '#0b7285'],
  ['Green', '#059669'],
  ['Violet', '#6b3fd4'],
  ['Rust', '#b5420f'],
];
const FONTS = [
  ['System sans', "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"],
  ['Helvetica', "'Helvetica Neue', Helvetica, Arial, sans-serif"],
  ['Georgia', "Georgia, 'Times New Roman', Times, serif"],
  ['Monospace', 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'],
];

export function ColorField({
  label,
  value,
  onChange,
  optional,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
}) {
  const id = useId();
  return (
    <div className="fm-field">
      <label htmlFor={id}>{label}</label>
      <div className="fm-color">
        <input
          type="color"
          aria-label={`Pick ${label.toLowerCase()}`}
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          id={id}
          type="text"
          value={value}
          placeholder={optional ? 'None' : undefined}
          onChange={(e) => onChange(e.target.value.trim())}
        />
        {optional && value && (
          <button
            type="button"
            className="fm-btn fm-icon is-small"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => onChange('')}
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="fm-field">
      <span className="fm-field-row">
        {label} <output>{value} px</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="fm-field">
      <span>{label}</span>
      <div className="fm-segmented is-fill" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const ALIGN: readonly (readonly [TextAlign, string])[] = [
  ['left', 'Left'],
  ['center', 'Center'],
  ['right', 'Right'],
];

function TextField({
  label,
  value,
  onChange,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rich?: boolean;
  code?: boolean;
  primary?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="fm-field">
      <span id={id}>{label}</span>
      <TokenField label={label} labelledBy={id} value={value} onChange={onChange} {...rest} />
    </div>
  );
}

interface InspectorPanelProps {
  name: string;
  slug: string;
  targetObject: string;
  objects: SObjectOption[];
  subject: string;
  preheader: string;
  theme: EmailTheme;
  selected: SelectedTarget | null;
  block: EmailBlock | null;
  fieldsLoading: boolean;
  tab: PanelTab;
  released: boolean;
  variables: string[];
  rules: Record<string, FieldRule>;
  hasBrand: boolean;
  onTabChange: (tab: PanelTab) => void;
  onRuleChange: (field: string, rule: FieldRule) => void;
  onApplyBrand: () => void;
  onConvertHtml: () => void;
  onNameChange: (value: string) => void;
  onSlugChange: (value: string) => void;
  onTargetObjectChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onPreheaderChange: (value: string) => void;
  onThemeChange: (patch: Partial<EmailTheme>) => void;
  onApplyBrandToAllButtons: () => void;
  onBlockChange: (updater: (block: EmailBlock) => EmailBlock) => void;
  onSelect: (target: SelectedTarget | null) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function InspectorPanel(props: InspectorPanelProps) {
  const { selected, block, tab, onTabChange } = props;
  const first = selected?.blockId === INBOX ? 'Inbox' : block ? 'Block' : 'Email';
  return (
    <aside className="fm-inspector" aria-label="Properties">
      <div className="fm-segmented is-fill" role="group" aria-label="Panel">
        {([['block', first], ['look', 'Look'], ['data', 'Data']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={tab === value} onClick={() => onTabChange(value)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'look' ? (
        <LookSettings {...props} />
      ) : tab === 'data' ? (
        <DataSettings {...props} />
      ) : selected?.blockId === INBOX ? (
        <InboxSettings {...props} />
      ) : block ? (
        <BlockSettings key={block.id} {...props} block={block} />
      ) : (
        <EmailSettings {...props} />
      )}
    </aside>
  );
}

function InboxSettings({
  subject,
  preheader,
  targetObject,
  fieldsLoading,
  onSubjectChange,
  onPreheaderChange,
  onSelect,
}: InspectorPanelProps) {
  return (
    <>
      <div className="fm-inspector-head">
        <h2>Inbox</h2>
        <button type="button" className="fm-btn fm-icon" aria-label="Email settings" onClick={() => onSelect(null)}>
          <X size={18} />
        </button>
      </div>
      <TextField primary label="Subject" value={subject} onChange={onSubjectChange} />
      <TextField label="Preview text" multiline value={preheader} onChange={onPreheaderChange} />
      <FieldPicker object={targetObject} loading={fieldsLoading} />
    </>
  );
}

function EmailSettings({
  name,
  slug,
  targetObject,
  objects,
  released,
  onNameChange,
  onSlugChange,
  onTargetObjectChange,
}: InspectorPanelProps) {
  return (
    <>
      <div className="fm-inspector-head">
        <h2>Email</h2>
      </div>
      <label className="fm-field">
        <span>Template name</span>
        <input type="text" value={name} onChange={(e) => onNameChange(e.target.value)} />
      </label>
      <label className="fm-field">
        <span>Salesforce object</span>
        <select value={targetObject} onChange={(e) => onTargetObjectChange(e.target.value)}>
          <option value="">No object</option>
          {targetObject && !objects.some((o) => o.apiName === targetObject) && (
            <option value={targetObject}>{targetObject}</option>
          )}
          {objects.map((o) => (
            <option key={o.apiName} value={o.apiName}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="fm-field">
        <span>Template ID</span>
        <input
          type="text"
          className="is-code"
          spellCheck={false}
          value={slug}
          readOnly={released}
          onChange={(e) => onSlugChange(e.target.value)}
        />
        <small>{released ? 'Flows use this ID, so it stays the same.' : 'Flow uses this ID to find the template.'}</small>
      </label>
    </>
  );
}

function DataSettings({ variables, rules, targetObject, fieldsLoading, onRuleChange }: InspectorPanelProps) {
  const { fields } = useFields();
  if (!variables.length)
    return (
      <>
        <p className="fm-note">Salesforce fields you add to this email appear here, so you can choose what happens when one is empty.</p>
        <FieldPicker object={targetObject} loading={fieldsLoading} />
      </>
    );
  return (
    <>
      <p className="fm-note">Choose what people see when a field is empty on the record.</p>
      {variables.map((name) => {
        const { fallback = '', required = false } = rules[name] ?? {};
        const label = fieldLabel(name, fields);
        return (
          <div key={name} className="fm-rule-row" role="group" aria-label={label}>
            <label className="fm-field">
              <span title={name}>{label}</span>
              <input
                type="text"
                value={required ? '' : fallback}
                disabled={required}
                placeholder={required ? 'Always needed' : 'Write a fallback'}
                onChange={(e) => onRuleChange(name, { fallback: e.target.value })}
              />
            </label>
            <label className="fm-check">
              <input type="checkbox" checked={required} onChange={(e) => onRuleChange(name, { fallback, required: e.target.checked })} />
              Don’t send without it
            </label>
          </div>
        );
      })}
    </>
  );
}

function LookSettings({ theme, hasBrand, onThemeChange, onApplyBrand, onApplyBrandToAllButtons }: InspectorPanelProps) {
  return (
    <>
      {hasBrand && (
        <div className="fm-brand-look">
          <button type="button" className="fm-btn is-outline" onClick={onApplyBrand}>
            Use your Brand settings
          </button>
          <p className="fm-note">Adds your color, logo, company name and address.</p>
        </div>
      )}
      <div>
        <ColorField label="Brand color" value={theme.brandColor} onChange={(brandColor) => onThemeChange({ brandColor })} />
        <div className="fm-swatches">
          {SWATCHES.map(([label, color]) => (
            <button
              key={color}
              type="button"
              style={{ backgroundColor: color }}
              aria-label={label}
              aria-pressed={theme.brandColor.toLowerCase() === color}
              onClick={() => onThemeChange({ brandColor: color })}
            />
          ))}
        </div>
        <button type="button" className="fm-link" onClick={onApplyBrandToAllButtons}>
          Use on all buttons
        </button>
      </div>
      <>
          <ColorField label="Page color" value={theme.backdropColor} onChange={(backdropColor) => onThemeChange({ backdropColor })} />
          <ColorField label="Email color" value={theme.canvasColor} onChange={(canvasColor) => onThemeChange({ canvasColor })} />
          <Slider label="Width" min={520} max={680} step={10} value={theme.contentWidth} onChange={(contentWidth) => onThemeChange({ contentWidth })} />
          <Slider label="Corners" min={0} max={20} step={2} value={theme.borderRadius} onChange={(borderRadius) => onThemeChange({ borderRadius })} />
          <label className="fm-field">
            <span>Font</span>
            <select value={theme.fontFamily} onChange={(e) => onThemeChange({ fontFamily: e.target.value })}>
              {!FONTS.some(([, stack]) => stack === theme.fontFamily) && (
                <option value={theme.fontFamily}>Current font</option>
              )}
              {FONTS.map(([label, stack]) => (
                <option key={label} value={stack}>
                  {label}
                </option>
              ))}
            </select>
          </label>
      </>
    </>
  );
}

function BlockSettings({
  block,
  selected,
  targetObject,
  fieldsLoading,
  onBlockChange,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
  onConvertHtml,
}: InspectorPanelProps & { block: EmailBlock }) {
  const child = Boolean(selected?.childId);
  const label = blockLabel(block.type);
  /** Patches only this block type, so a stale handler can never write foreign keys. */
  const patch = (change: object) => onBlockChange((b) => (b.type === block.type ? ({ ...b, ...change } as EmailBlock) : b));
  const takesFields = !['columns', 'divider', 'spacer', 'items'].includes(block.type);
  const button = (Icon: typeof Copy, text: string, onClick: () => void) => (
    <button type="button" className="fm-btn fm-icon" title={text} aria-label={`${text} ${label}`} onClick={onClick}>
      <Icon size={17} />
    </button>
  );
  return (
    <>
      <div className="fm-inspector-head">
        {child && (
          <button
            type="button"
            className="fm-btn fm-icon"
            aria-label="Back to columns"
            onClick={() => onSelect({ blockId: selected!.blockId })}
          >
            <ArrowLeft size={17} />
          </button>
        )}
        <h2>{label}</h2>
        {!child && (
          <>
            {button(ArrowUp, 'Move up', () => onMove(-1))}
            {button(ArrowDown, 'Move down', () => onMove(1))}
            {button(Copy, 'Duplicate', onDuplicate)}
          </>
        )}
        {button(Trash2, 'Delete', onDelete)}
      </div>

      {block.type === 'header' && (
        <>
          <TextField primary label="Brand name" value={block.brandName} onChange={(brandName) => patch({ brandName })} />
          <TextField label="Logo URL" placeholder="https://" value={block.logoUrl} onChange={(logoUrl) => patch({ logoUrl })} />
          <TextField label="Badge" value={block.badgeText} onChange={(badgeText) => patch({ badgeText })} />
        </>
      )}
      {block.type === 'heading' && (
        <>
          <TextField primary label="Text" value={block.text} onChange={(text) => patch({ text })} />
          <Choice
            label="Size"
            value={block.level}
            options={[
              [1, 'Large'],
              [2, 'Medium'],
              [3, 'Small'],
            ]}
            onChange={(level) => patch({ level })}
          />
        </>
      )}
      {block.type === 'text' && (
        <TextField primary multiline rich label="Text" value={block.text} onChange={(text) => patch({ text })} />
      )}
      {block.type === 'button' && (
        <>
          <TextField primary label="Label" value={block.label} onChange={(value) => patch({ label: value })} />
          <TextField label="Link" placeholder="https://" value={block.url} onChange={(url) => patch({ url })} />
        </>
      )}
      {block.type === 'image' && (
        <>
          <TextField primary label="Image URL" placeholder="https://" value={block.src} onChange={(src) => patch({ src })} />
          <TextField label="Description" value={block.alt} onChange={(alt) => patch({ alt })} />
          <TextField label="Link" placeholder="https://" value={block.href} onChange={(href) => patch({ href })} />
          <Slider label="Width" min={80} max={600} step={8} value={block.width} onChange={(width) => patch({ width })} />
        </>
      )}
      {block.type === 'keyValue' && (
        <TableRows title={block.title} rows={block.rows} onChange={patch} />
      )}
      {block.type === 'callout' && (
        <>
          <label className="fm-field">
            <span>Style</span>
            <select value={block.tone} onChange={(e) => patch({ tone: e.target.value as CalloutTone })}>
              <option value="info">Information</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
              <option value="code">Verification code</option>
            </select>
          </label>
          <TextField label="Title" value={block.title} onChange={(title) => patch({ title })} />
          <TextField
            primary
            multiline
            rich={block.tone !== 'code'}
            label={block.tone === 'code' ? 'Code' : 'Text'}
            value={block.body}
            onChange={(body) => patch({ body })}
          />
        </>
      )}
      {block.type === 'columns' && (
        <>
          <Choice<ColumnRatio>
            label="Split"
            value={block.ratio}
            options={[
              ['50-50', '1 : 1'],
              ['33-67', '1 : 2'],
              ['67-33', '2 : 1'],
            ]}
            onChange={(ratio) => patch({ ratio })}
          />
          <Slider label="Gap" min={8} max={32} step={2} value={block.gap} onChange={(gap) => patch({ gap })} />
        </>
      )}
      {block.type === 'divider' && (
        <>
          <ColorField label="Color" value={block.color} onChange={(color) => patch({ color })} />
          <Slider label="Thickness" min={1} max={4} value={block.thickness} onChange={(thickness) => patch({ thickness })} />
        </>
      )}
      {block.type === 'spacer' && (
        <Slider label="Height" min={8} max={64} step={4} value={block.height} onChange={(height) => patch({ height })} />
      )}
      {block.type === 'items' && (
        <p className="fm-note">
          {['Order', 'Quote', 'Opportunity'].includes(targetObject)
            ? `Lists up to 50 products from the ${targetObject}. A record without products is not sent.`
            : 'Choose Order, Quote or Opportunity as the Salesforce object to list its products.'}
        </p>
      )}
      {block.type === 'html' && (
        <>
          <TextField primary multiline code label="HTML" value={block.html} onChange={(html) => patch({ html })} />
          {!child && (
            <div>
              <button type="button" className="fm-btn is-outline" onClick={onConvertHtml}>
                Turn into blocks
              </button>
              <p className="fm-note">Text, pictures and buttons become blocks you can click and edit. You can undo this.</p>
            </div>
          )}
        </>
      )}
      {block.type === 'footer' && (
        <>
          <TextField label="Company" value={block.companyName} onChange={(companyName) => patch({ companyName })} />
          <TextField label="Address" value={block.address} onChange={(address) => patch({ address })} />
          <TextField primary multiline rich label="Note" value={block.note} onChange={(note) => patch({ note })} />
          <TextField label="Link text" value={block.linkLabel} onChange={(linkLabel) => patch({ linkLabel })} />
          <TextField label="Link" placeholder="https://" value={block.linkUrl} onChange={(linkUrl) => patch({ linkUrl })} />
        </>
      )}

      {takesFields && <FieldPicker object={targetObject} loading={fieldsLoading} />}

      {'align' in block && (
        <Choice label="Align" value={block.align} options={ALIGN} onChange={(align) => patch({ align })} />
      )}
      {block.type === 'text' && (
        <Slider label="Text size" min={12} max={20} value={block.fontSize} onChange={(fontSize) => patch({ fontSize })} />
      )}
      {block.type === 'heading' && (
        <ColorField label="Color" value={block.color} onChange={(color) => patch({ color })} />
      )}
      {block.type === 'button' && (
        <>
          <ColorField label="Color" value={block.buttonColor} onChange={(buttonColor) => patch({ buttonColor })} />
          <label className="fm-check">
            <input type="checkbox" checked={block.fullWidth} onChange={(e) => patch({ fullWidth: e.target.checked })} />
            Full width
          </label>
        </>
      )}

      {block.type !== 'spacer' && (
        <details>
          <summary>Spacing and background</summary>
          <div className="fm-details">
            <div className="fm-pads">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <label key={side} className="fm-field">
                  <span>{side[0].toUpperCase() + side.slice(1)}</span>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={block.padding[side]}
                    onChange={(e) =>
                      patch({ padding: { ...block.padding, [side]: Math.max(0, Number(e.target.value)) } })
                    }
                  />
                </label>
              ))}
            </div>
            <ColorField
              optional
              label="Background"
              value={block.backgroundColor || ''}
              onChange={(color) => patch({ backgroundColor: color || undefined })}
            />
          </div>
        </details>
      )}
    </>
  );
}

function TableRows({
  title,
  rows,
  onChange,
}: {
  title: string;
  rows: KeyValueRow[];
  onChange: (change: { title?: string; rows?: KeyValueRow[] }) => void;
}) {
  const edit = (id: string, change: Partial<KeyValueRow>) =>
    onChange({ rows: rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
  return (
    <>
      <TextField label="Title" value={title} onChange={(value) => onChange({ title: value })} />
      <div className="fm-field">
        <span>Rows</span>
        {rows.map((row, i) => (
          <div key={row.id} className="fm-table-row" role="group" aria-label={`Row ${i + 1}`}>
            <TokenField label="Label" placeholder="Label" value={row.label} onChange={(label) => edit(row.id, { label })} />
            <TokenField
              primary={i === rows.length - 1}
              label="Value"
              placeholder="Value"
              value={row.value}
              onChange={(value) => edit(row.id, { value })}
            />
            <button
              type="button"
              className="fm-btn fm-icon is-small"
              title="Emphasize"
              aria-label={`Emphasize row ${i + 1}`}
              aria-pressed={Boolean(row.emphasize)}
              onClick={() => edit(row.id, { emphasize: !row.emphasize })}
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              className="fm-btn fm-icon is-small"
              title="Remove row"
              aria-label={`Remove row ${i + 1}`}
              onClick={() => onChange({ rows: rows.filter((r) => r.id !== row.id) })}
            >
              <X size={15} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="fm-link"
          onClick={() => onChange({ rows: [...rows, { id: nextBlockId('row'), label: 'Label', value: '' }] })}
        >
          <Plus size={15} /> Add row
        </button>
      </div>
    </>
  );
}
