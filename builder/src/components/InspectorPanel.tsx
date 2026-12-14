import React from 'react';
import { Bold, Italic, Link2, Paintbrush, Plus, Trash2 } from 'lucide-react';
import { nextBlockId } from '../data/starters';
import type {
  CalloutTone,
  ColumnRatio,
  EmailBlock,
  EmailTheme,
  MergeFieldOption,
  Padding,
  TextAlign,
} from '../types/template';
import { MergeFieldPopover } from './MergeFieldPopover';

const BRAND_SWATCHES = ['#2563eb', '#0f172a', '#059669', '#4f46e5', '#0284c7', '#dc2626', '#d97706'];

interface InspectorPanelProps {
  theme: EmailTheme;
  selectedBlock: EmailBlock | null;
  fields: MergeFieldOption[];
  onThemeChange: (patch: Partial<EmailTheme>) => void;
  onApplyBrandToAllButtons: () => void;
  onBlockChange: (updater: (block: EmailBlock) => EmailBlock) => void;
  onRegisterActiveInput: (inserter: (token: string) => void) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  theme,
  selectedBlock,
  fields,
  onThemeChange,
  onApplyBrandToAllButtons,
  onBlockChange,
  onRegisterActiveInput,
}) => {
  if (!selectedBlock) {
    return (
      <aside className="fm-inspector">
        <div className="fm-inspector-header">
          <h3>Global Email Theme</h3>
          <p>Click any block on the canvas to edit its properties.</p>
        </div>

        <div className="fm-inspector-body">
          <div className="fm-prop-group">
            <label className="fm-field">
              <span>Primary Brand Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={theme.brandColor}
                  onChange={(e) => onThemeChange({ brandColor: e.target.value })}
                />
                <input
                  type="text"
                  value={theme.brandColor}
                  onChange={(e) => onThemeChange({ brandColor: e.target.value })}
                />
              </div>
              <div className="fm-swatches">
                {BRAND_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`fm-swatch ${theme.brandColor === c ? 'is-active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => onThemeChange({ brandColor: c })}
                    aria-label={`Set brand color ${c}`}
                  />
                ))}
              </div>
              <button
                type="button"
                className="fm-btn fm-btn-secondary fm-btn-sm"
                style={{ marginTop: 6 }}
                onClick={onApplyBrandToAllButtons}
              >
                <Paintbrush size={12} /> Apply Brand Color to All Buttons
              </button>
            </label>

            <label className="fm-field">
              <span>Backdrop Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={theme.backdropColor}
                  onChange={(e) => onThemeChange({ backdropColor: e.target.value })}
                />
                <input
                  type="text"
                  value={theme.backdropColor}
                  onChange={(e) => onThemeChange({ backdropColor: e.target.value })}
                />
              </div>
            </label>

            <label className="fm-field">
              <span>Email Canvas Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={theme.canvasColor}
                  onChange={(e) => onThemeChange({ canvasColor: e.target.value })}
                />
                <input
                  type="text"
                  value={theme.canvasColor}
                  onChange={(e) => onThemeChange({ canvasColor: e.target.value })}
                />
              </div>
            </label>

            <label className="fm-field">
              <span>Content Width ({theme.contentWidth}px)</span>
              <input
                type="range"
                min={520}
                max={680}
                step={10}
                value={theme.contentWidth}
                onChange={(e) => onThemeChange({ contentWidth: Number(e.target.value) })}
              />
            </label>

            <label className="fm-field">
              <span>Card Corner Radius ({theme.borderRadius}px)</span>
              <input
                type="range"
                min={0}
                max={20}
                step={2}
                value={theme.borderRadius}
                onChange={(e) => onThemeChange({ borderRadius: Number(e.target.value) })}
              />
            </label>

            <label className="fm-field">
              <span>Font Stack</span>
              <select
                value={theme.fontFamily}
                onChange={(e) => onThemeChange({ fontFamily: e.target.value })}
              >
                <option value="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
                  System Sans (Recommended)
                </option>
                <option value="Georgia, 'Times New Roman', Times, serif">Editorial Serif</option>
                <option value="'Helvetica Neue', Helvetica, Arial, sans-serif">Classic Helvetica</option>
                <option value="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">
                  Monospace
                </option>
              </select>
            </label>
          </div>
        </div>
      </aside>
    );
  }

  const updatePadding = (key: keyof Padding, value: number) => {
    onBlockChange((b) => ({ ...b, padding: { ...b.padding, [key]: Math.max(0, value) } }));
  };

  const renderAlign = (current: TextAlign, onChange: (a: TextAlign) => void) => (
    <div className="fm-field">
      <span>Alignment</span>
      <div className="fm-align-group">
        {(['left', 'center', 'right'] as TextAlign[]).map((a) => (
          <button
            key={a}
            type="button"
            className={current === a ? 'is-active' : ''}
            onClick={() => onChange(a)}
          >
            {a[0].toUpperCase() + a.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );

  const renderTextWithMerge = (
    label: string,
    value: string,
    onChange: (val: string) => void,
    multiline = false,
    richFormat = false
  ) => (
    <div className="fm-field">
      <div className="fm-field-head">
        <span>{label}</span>
        <div className="fm-format-bar">
          {richFormat && (
            <>
              <button
                type="button"
                className="fm-icon-chip"
                title="Insert bold text"
                aria-label="Insert bold text"
                onClick={() => onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}**bold text**`)}
              >
                <Bold size={12} />
              </button>
              <button
                type="button"
                className="fm-icon-chip"
                title="Insert italic text"
                aria-label="Insert italic text"
                onClick={() => onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}*italic text*`)}
              >
                <Italic size={12} />
              </button>
              <button
                type="button"
                className="fm-icon-chip"
                title="Insert link"
                aria-label="Insert link"
                onClick={() => onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}[link label](https://example.com)`)}
              >
                <Link2 size={12} />
              </button>
            </>
          )}
          <MergeFieldPopover fields={fields} onInsert={(tok) => onChange(`${value}${tok}`)} />
        </div>
      </div>
      {multiline ? (
        <textarea
          rows={4}
          value={value}
          onFocus={() => onRegisterActiveInput((tok) => onChange(`${value}${tok}`))}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type="text"
          value={value}
          onFocus={() => onRegisterActiveInput((tok) => onChange(`${value}${tok}`))}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );

  return (
    <aside className="fm-inspector">
      <div className="fm-inspector-header">
        <h3>Block: {selectedBlock.type}</h3>
        <p>Double-click headings/text on canvas to edit inline.</p>
      </div>

      <div className="fm-inspector-body">
        {selectedBlock.type === 'header' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Brand Name', selectedBlock.brandName, (brandName) =>
              onBlockChange((b) => (b.type === 'header' ? { ...b, brandName } : b))
            )}
            {renderTextWithMerge('Logo URL (optional)', selectedBlock.logoUrl, (logoUrl) =>
              onBlockChange((b) => (b.type === 'header' ? { ...b, logoUrl } : b))
            )}
            {renderTextWithMerge('Badge Text', selectedBlock.badgeText, (badgeText) =>
              onBlockChange((b) => (b.type === 'header' ? { ...b, badgeText } : b))
            )}
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'header' ? { ...b, align } : b))
            )}
          </div>
        )}

        {selectedBlock.type === 'heading' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Heading Text', selectedBlock.text, (text) =>
              onBlockChange((b) => (b.type === 'heading' ? { ...b, text } : b))
            )}
            <label className="fm-field">
              <span>Heading Level</span>
              <select
                value={selectedBlock.level}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'heading' ? { ...b, level: Number(e.target.value) as 1 | 2 | 3 } : b
                  )
                }
              >
                <option value={1}>H1 (26px)</option>
                <option value={2}>H2 (20px)</option>
                <option value={3}>H3 (16px)</option>
              </select>
            </label>
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'heading' ? { ...b, align } : b))
            )}
            <label className="fm-field">
              <span>Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={selectedBlock.color}
                  onChange={(e) =>
                    onBlockChange((b) => (b.type === 'heading' ? { ...b, color: e.target.value } : b))
                  }
                />
                <input
                  type="text"
                  value={selectedBlock.color}
                  onChange={(e) =>
                    onBlockChange((b) => (b.type === 'heading' ? { ...b, color: e.target.value } : b))
                  }
                />
              </div>
            </label>
          </div>
        )}

        {selectedBlock.type === 'text' && (
          <div className="fm-prop-group">
            {renderTextWithMerge(
              'Body',
              selectedBlock.text,
              (text) => onBlockChange((b) => (b.type === 'text' ? { ...b, text } : b)),
              true,
              true
            )}
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'text' ? { ...b, align } : b))
            )}
            <label className="fm-field">
              <span>Font Size ({selectedBlock.fontSize}px)</span>
              <input
                type="range"
                min={12}
                max={20}
                value={selectedBlock.fontSize}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'text' ? { ...b, fontSize: Number(e.target.value) } : b
                  )
                }
              />
            </label>
          </div>
        )}

        {selectedBlock.type === 'button' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Button Label', selectedBlock.label, (label) =>
              onBlockChange((b) => (b.type === 'button' ? { ...b, label } : b))
            )}
            {renderTextWithMerge('Destination URL', selectedBlock.url, (url) =>
              onBlockChange((b) => (b.type === 'button' ? { ...b, url } : b))
            )}
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'button' ? { ...b, align } : b))
            )}
            <label className="fm-field">
              <span>Button Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={selectedBlock.buttonColor}
                  onChange={(e) =>
                    onBlockChange((b) =>
                      b.type === 'button' ? { ...b, buttonColor: e.target.value } : b
                    )
                  }
                />
                <input
                  type="text"
                  value={selectedBlock.buttonColor}
                  onChange={(e) =>
                    onBlockChange((b) =>
                      b.type === 'button' ? { ...b, buttonColor: e.target.value } : b
                    )
                  }
                />
              </div>
            </label>
            <label className="fm-toggle-label">
              <input
                type="checkbox"
                checked={selectedBlock.fullWidth}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'button' ? { ...b, fullWidth: e.target.checked } : b
                  )
                }
              />
              <span>Full width button</span>
            </label>
          </div>
        )}

        {selectedBlock.type === 'image' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Image URL', selectedBlock.src, (src) =>
              onBlockChange((b) => (b.type === 'image' ? { ...b, src } : b))
            )}
            {renderTextWithMerge('Alt Text', selectedBlock.alt, (alt) =>
              onBlockChange((b) => (b.type === 'image' ? { ...b, alt } : b))
            )}
            {renderTextWithMerge('Click Link URL (optional)', selectedBlock.href, (href) =>
              onBlockChange((b) => (b.type === 'image' ? { ...b, href } : b))
            )}
            <label className="fm-field">
              <span>Width ({selectedBlock.width}px)</span>
              <input
                type="range"
                min={80}
                max={600}
                step={8}
                value={selectedBlock.width}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'image' ? { ...b, width: Number(e.target.value) } : b
                  )
                }
              />
            </label>
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'image' ? { ...b, align } : b))
            )}
          </div>
        )}

        {selectedBlock.type === 'keyValue' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Table Title', selectedBlock.title, (title) =>
              onBlockChange((b) => (b.type === 'keyValue' ? { ...b, title } : b))
            )}
            <div className="fm-kv-rows">
              <div className="fm-field-head">
                <span>Rows</span>
                <button
                  type="button"
                  className="fm-btn fm-btn-ghost fm-btn-sm"
                  onClick={() =>
                    onBlockChange((b) =>
                      b.type === 'keyValue'
                        ? {
                            ...b,
                            rows: [...b.rows, { id: nextBlockId('row'), label: 'Label', value: '{{value}}' }],
                          }
                        : b
                    )
                  }
                >
                  <Plus size={12} /> Add Row
                </button>
              </div>
              {selectedBlock.rows.map((row) => (
                <div key={row.id} className="fm-kv-row-editor">
                  <input
                    type="text"
                    value={row.label}
                    placeholder="Label"
                    onChange={(e) =>
                      onBlockChange((b) =>
                        b.type === 'keyValue'
                          ? {
                              ...b,
                              rows: b.rows.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r)),
                            }
                          : b
                      )
                    }
                  />
                  <input
                    type="text"
                    value={row.value}
                    placeholder="{{Order.TotalAmount}}"
                    onChange={(e) =>
                      onBlockChange((b) =>
                        b.type === 'keyValue'
                          ? {
                              ...b,
                              rows: b.rows.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r)),
                            }
                          : b
                      )
                    }
                  />
                  <label title="Bold / emphasize">
                    <input
                      type="checkbox"
                      checked={Boolean(row.emphasize)}
                      onChange={(e) =>
                        onBlockChange((b) =>
                          b.type === 'keyValue'
                            ? {
                                ...b,
                                rows: b.rows.map((r) =>
                                  r.id === row.id ? { ...r, emphasize: e.target.checked } : r
                                ),
                              }
                            : b
                        )
                      }
                    />
                    B
                  </label>
                  <button
                    type="button"
                    className="fm-btn fm-btn-ghost fm-btn-icon"
                    aria-label="Remove row"
                    onClick={() =>
                      onBlockChange((b) =>
                        b.type === 'keyValue'
                          ? { ...b, rows: b.rows.filter((r) => r.id !== row.id) }
                          : b
                      )
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedBlock.type === 'callout' && (
          <div className="fm-prop-group">
            <label className="fm-field">
              <span>Tone</span>
              <select
                value={selectedBlock.tone}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'callout' ? { ...b, tone: e.target.value as CalloutTone } : b
                  )
                }
              >
                <option value="info">Info (Blue)</option>
                <option value="success">Success (Green)</option>
                <option value="warning">Warning (Amber)</option>
                <option value="code">OTP / Verification Code</option>
              </select>
            </label>
            {renderTextWithMerge('Title', selectedBlock.title, (title) =>
              onBlockChange((b) => (b.type === 'callout' ? { ...b, title } : b))
            )}
            {renderTextWithMerge(
              'Body',
              selectedBlock.body,
              (body) => onBlockChange((b) => (b.type === 'callout' ? { ...b, body } : b)),
              true,
              selectedBlock.tone !== 'code'
            )}
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'callout' ? { ...b, align } : b))
            )}
          </div>
        )}

        {selectedBlock.type === 'columns' && (
          <div className="fm-prop-group">
            <label className="fm-field">
              <span>Column Split</span>
              <select
                value={selectedBlock.ratio}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'columns' ? { ...b, ratio: e.target.value as ColumnRatio } : b
                  )
                }
              >
                <option value="50-50">50% / 50%</option>
                <option value="33-67">33% / 67%</option>
                <option value="67-33">67% / 33%</option>
              </select>
            </label>
            <label className="fm-field">
              <span>Column Gap ({selectedBlock.gap}px)</span>
              <input
                type="range"
                min={8}
                max={32}
                step={2}
                value={selectedBlock.gap}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'columns' ? { ...b, gap: Number(e.target.value) } : b
                  )
                }
              />
            </label>
          </div>
        )}

        {selectedBlock.type === 'divider' && (
          <div className="fm-prop-group">
            <label className="fm-field">
              <span>Line Color</span>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={selectedBlock.color}
                  onChange={(e) =>
                    onBlockChange((b) => (b.type === 'divider' ? { ...b, color: e.target.value } : b))
                  }
                />
                <input
                  type="text"
                  value={selectedBlock.color}
                  onChange={(e) =>
                    onBlockChange((b) => (b.type === 'divider' ? { ...b, color: e.target.value } : b))
                  }
                />
              </div>
            </label>
            <label className="fm-field">
              <span>Thickness ({selectedBlock.thickness}px)</span>
              <input
                type="range"
                min={1}
                max={4}
                value={selectedBlock.thickness}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'divider' ? { ...b, thickness: Number(e.target.value) } : b
                  )
                }
              />
            </label>
          </div>
        )}

        {selectedBlock.type === 'spacer' && (
          <div className="fm-prop-group">
            <label className="fm-field">
              <span>Height ({selectedBlock.height}px)</span>
              <input
                type="range"
                min={8}
                max={64}
                step={4}
                value={selectedBlock.height}
                onChange={(e) =>
                  onBlockChange((b) =>
                    b.type === 'spacer' ? { ...b, height: Number(e.target.value) } : b
                  )
                }
              />
            </label>
          </div>
        )}

        {selectedBlock.type === 'html' && (
          <div className="fm-prop-group">
            {renderTextWithMerge(
              'Raw HTML',
              selectedBlock.html,
              (html) => onBlockChange((b) => (b.type === 'html' ? { ...b, html } : b)),
              true
            )}
          </div>
        )}

        {selectedBlock.type === 'footer' && (
          <div className="fm-prop-group">
            {renderTextWithMerge('Company Name', selectedBlock.companyName, (companyName) =>
              onBlockChange((b) => (b.type === 'footer' ? { ...b, companyName } : b))
            )}
            {renderTextWithMerge('Address', selectedBlock.address, (address) =>
              onBlockChange((b) => (b.type === 'footer' ? { ...b, address } : b))
            )}
            {renderTextWithMerge(
              'Footer Note',
              selectedBlock.note,
              (note) => onBlockChange((b) => (b.type === 'footer' ? { ...b, note } : b)),
              true,
              true
            )}
            {renderTextWithMerge('Link Label', selectedBlock.linkLabel, (linkLabel) =>
              onBlockChange((b) => (b.type === 'footer' ? { ...b, linkLabel } : b))
            )}
            {renderTextWithMerge('Link URL', selectedBlock.linkUrl, (linkUrl) =>
              onBlockChange((b) => (b.type === 'footer' ? { ...b, linkUrl } : b))
            )}
            {renderAlign(selectedBlock.align, (align) =>
              onBlockChange((b) => (b.type === 'footer' ? { ...b, align } : b))
            )}
          </div>
        )}

        {selectedBlock.type !== 'spacer' && (
          <div className="fm-prop-group fm-prop-spacing">
            <div className="fm-field">
              <div className="fm-field-head">
                <span>Block Background</span>
                {selectedBlock.backgroundColor && (
                  <button
                    type="button"
                    className="fm-btn fm-btn-ghost fm-btn-sm"
                    onClick={() => onBlockChange((b) => ({ ...b, backgroundColor: undefined }))}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="fm-color-row">
                <input
                  type="color"
                  value={selectedBlock.backgroundColor || '#ffffff'}
                  onChange={(e) => onBlockChange((b) => ({ ...b, backgroundColor: e.target.value }))}
                />
                <input
                  type="text"
                  placeholder="transparent"
                  value={selectedBlock.backgroundColor || ''}
                  onChange={(e) =>
                    onBlockChange((b) => ({
                      ...b,
                      backgroundColor: e.target.value.trim() || undefined,
                    }))
                  }
                />
              </div>
            </div>

            <div className="fm-group-title" style={{ marginTop: 6 }}>Padding (px)</div>
            <div className="fm-padding-grid">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <label key={side}>
                  <span>{side[0].toUpperCase() + side.slice(1)}</span>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={selectedBlock.padding[side]}
                    onChange={(e) => updatePadding(side, Number(e.target.value))}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
