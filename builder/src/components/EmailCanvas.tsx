import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus } from 'lucide-react';
import type {
  BlockType,
  ColumnChildBlock,
  ColumnsBlock,
  EmailBlock,
  EmailDocument,
  EmailTheme,
} from '../types/template';
import { ITEMS_MARK, showItems } from '../compiler/compileEmail';
import { PALETTE_ITEMS, blockLabel } from './BlocksPalette';
import { TokenField, TokenText } from './TokenField';
import { usePopover } from './ui';

export interface SelectedTarget {
  blockId: string;
  columnSide?: 'left' | 'right';
  childId?: string;
}

/** Selecting the subject and preview text uses the same selection as blocks. */
export const INBOX = 'inbox';

interface EmailCanvasProps {
  doc: EmailDocument;
  subject: string;
  preheader: string;
  selected: SelectedTarget | null;
  onSubjectChange: (val: string) => void;
  onPreheaderChange: (val: string) => void;
  onSelect: (target: SelectedTarget | null) => void;
  onInsertBlockAt: (index: number, type: BlockType) => void;
  onAddColumnChild: (parentId: string, side: 'left' | 'right', type: ColumnChildBlock['type']) => void;
  onInlineTextUpdate: (blockId: string, newText: string) => void;
}

function renderBlockPreview(block: EmailBlock, theme: EmailTheme, editor?: React.ReactNode): React.ReactNode {
  const txt = (s: string) => <TokenText value={s} />;
  const rich = (s: string) => <TokenText value={s} rich linkColor={theme.brandColor} />;
  const pad = `${block.padding.top}px ${block.padding.right}px ${block.padding.bottom}px ${block.padding.left}px`;
  const style: React.CSSProperties = {
    padding: pad,
    backgroundColor: block.backgroundColor || 'transparent',
    fontFamily: theme.fontFamily,
  };

  switch (block.type) {
    case 'header':
      return (
        <div style={{ ...style, textAlign: block.align }}>
          {block.logoUrl ? (
            <img
              src={block.logoUrl}
              alt={block.brandName}
              style={{ width: block.logoWidth, maxWidth: '100%', height: 'auto', display: 'inline-block' }}
            />
          ) : (
            <div style={{ fontSize: 18, fontWeight: 700, color: block.textColor || theme.textColor }}>
              {txt(block.brandName)}
            </div>
          )}
          {block.badgeText && (
            <div style={{ marginTop: 6 }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 10px',
                  borderRadius: 999,
                  backgroundColor: `${theme.brandColor}18`,
                  color: theme.brandColor,
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {txt(block.badgeText)}
              </span>
            </div>
          )}
        </div>
      );
    case 'heading': {
      const size = block.level === 1 ? 26 : block.level === 2 ? 20 : 16;
      return (
        <div style={{ ...style, textAlign: block.align }}>
          <div
            style={{
              fontSize: size,
              lineHeight: 1.3,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: block.color || theme.textColor,
            }}
          >
            {editor ?? (block.text ? txt(block.text) : 'Heading')}
          </div>
        </div>
      );
    }
    case 'text':
      return (
        <div
          style={{
            ...style,
            textAlign: block.align,
            fontSize: block.fontSize,
            lineHeight: block.lineHeight,
            color: block.color || theme.textColor,
            whiteSpace: 'pre-wrap',
          }}
        >
          {editor ?? (block.text ? rich(block.text) : 'Text')}
        </div>
      );
    case 'button':
      return (
        <div style={{ ...style, textAlign: block.align }}>
          <span
            style={{
              display: block.fullWidth ? 'block' : 'inline-block',
              textAlign: 'center',
              backgroundColor: block.buttonColor || theme.brandColor,
              color: block.textColor || '#ffffff',
              padding: '12px 24px',
              borderRadius: block.borderRadius,
              fontSize: 15,
              fontWeight: 600,
            }}
          >
            {editor ?? (block.label ? txt(block.label) : 'Button')}
          </span>
        </div>
      );
    case 'image':
      return (
        <div style={{ ...style, textAlign: block.align }}>
          <img
            src={block.src}
            alt={block.alt}
            style={{
              width: block.width,
              maxWidth: '100%',
              height: 'auto',
              borderRadius: block.borderRadius,
              display: block.align === 'center' ? 'inline-block' : 'block',
            }}
          />
        </div>
      );
    case 'keyValue':
      return (
        <div style={style}>
          <div
            style={{
              backgroundColor: block.surfaceColor,
              border: `1px solid ${block.borderColor}`,
              borderRadius: Math.min(12, theme.borderRadius),
              overflow: 'hidden',
            }}
          >
            {block.title && (
              <div
                style={{
                  padding: '10px 14px',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: theme.mutedColor,
                  borderBottom: `1px solid ${block.borderColor}`,
                }}
              >
                {txt(block.title)}
              </div>
            )}
            {block.rows.map((row, i) => (
              <div
                key={row.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderTop: i === 0 && !block.title ? 'none' : `1px solid ${block.borderColor}`,
                }}
              >
                <span style={{ fontSize: 13, color: theme.mutedColor }}>{txt(row.label)}</span>
                <span
                  style={{
                    fontSize: row.emphasize ? 15 : 14,
                    fontWeight: row.emphasize ? 700 : 500,
                    color: theme.textColor,
                  }}
                >
                  {txt(row.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    case 'callout': {
      const tones: Record<string, { bg: string; border: string; accent: string }> = {
        info: { bg: '#EFF6FF', border: '#BFDBFE', accent: '#1D4ED8' },
        success: { bg: '#ECFDF5', border: '#A7F3D0', accent: '#047857' },
        warning: { bg: '#FFFBEB', border: '#FDE68A', accent: '#B45309' },
        code: { bg: '#F8FAFC', border: '#CBD5E1', accent: '#0F172A' },
      };
      const p = tones[block.tone] || tones.info;
      return (
        <div style={style}>
          <div
            style={{
              backgroundColor: p.bg,
              border: `1px solid ${p.border}`,
              borderLeft: block.tone === 'code' ? `1px solid ${p.border}` : `4px solid ${p.accent}`,
              borderRadius: Math.min(10, theme.borderRadius),
              padding: '14px 18px',
              textAlign: block.align,
            }}
          >
            {block.title && (
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: p.accent,
                  marginBottom: 4,
                }}
              >
                {txt(block.title)}
              </div>
            )}
            <div
              style={
                block.tone === 'code'
                  ? {
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 26,
                      fontWeight: 700,
                      letterSpacing: '0.18em',
                      color: p.accent,
                    }
                  : { fontSize: 14, lineHeight: 1.55, color: theme.textColor, whiteSpace: 'pre-wrap' }
              }
            >
              {editor ?? (block.tone === 'code' ? txt(block.body) : rich(block.body))}
            </div>
          </div>
        </div>
      );
    }
    case 'divider':
      return (
        <div style={style}>
          <div style={{ borderTop: `${block.thickness}px solid ${block.color}` }} />
        </div>
      );
    case 'spacer':
      return (
        <div
          style={{
            height: block.height,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            color: '#4a5b78',
          }}
        >
          {block.height >= 20 && `${block.height}px`}
        </div>
      );
    case 'items':
      return (
        <div style={style}>
          <div dangerouslySetInnerHTML={{ __html: showItems(ITEMS_MARK) }} />
          <p className="fm-items-note">Example rows. Each email lists the products on its own record.</p>
        </div>
      );
    case 'html':
      return (
        <div style={style}>
          <div className="fm-html-block-badge">Custom HTML</div>
          <pre className="fm-html-block-code">{block.html}</pre>
        </div>
      );
    case 'footer':
      return (
        <div
          style={{
            ...style,
            textAlign: block.align,
            fontSize: 12,
            lineHeight: 1.6,
            color: block.color || theme.mutedColor,
          }}
        >
          {block.companyName && (
            <div>
              <strong>{txt(block.companyName)}</strong>
            </div>
          )}
          {block.address && <div>{txt(block.address)}</div>}
          {block.note && <div>{rich(block.note)}</div>}
          {block.linkLabel && (
            <div style={{ textDecoration: 'underline' }}>{txt(block.linkLabel)}</div>
          )}
        </div>
      );
    case 'columns':
      return null;
  }
}

function Columns({
  block,
  theme,
  selected,
  onSelect,
  onAdd,
}: {
  block: ColumnsBlock;
  theme: EmailTheme;
  selected: SelectedTarget | null;
  onSelect: (target: SelectedTarget) => void;
  onAdd: (side: 'left' | 'right', type: ColumnChildBlock['type']) => void;
}) {
  const { top, right, bottom, left } = block.padding;
  const columns = block.ratio === '33-67' ? '1fr 2fr' : block.ratio === '67-33' ? '2fr 1fr' : '1fr 1fr';
  return (
    <div
      style={{
        padding: `${top}px ${right}px ${bottom}px ${left}px`,
        backgroundColor: block.backgroundColor,
        display: 'grid',
        gridTemplateColumns: columns,
        gap: block.gap,
      }}
    >
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className="fm-col">
          {(side === 'left' ? block.leftBlocks : block.rightBlocks).map((child) => (
            <div
              key={child.id}
              className={`fm-col-child ${selected?.childId === child.id ? 'is-selected' : ''}`}
              tabIndex={0}
              aria-label={`${blockLabel(child.type)} in the ${side} column. Press Enter to edit.`}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ blockId: block.id, columnSide: side, childId: child.id });
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.target !== e.currentTarget) return;
                e.stopPropagation();
                onSelect({ blockId: block.id, columnSide: side, childId: child.id });
              }}
            >
              {renderBlockPreview(child, theme)}
            </div>
          ))}
          <div className="fm-col-add" role="group" aria-label={`Add to the ${side} column`}>
            {(['text', 'button', 'image'] as const).map((type) => (
              <button
                key={type}
                type="button"
                className="fm-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd(side, type);
                }}
              >
                <Plus size={14} />
                {blockLabel(type)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface SortableBlockProps {
  block: EmailBlock;
  theme: EmailTheme;
  selected: SelectedTarget | null;
  onSelect: (target: SelectedTarget) => void;
  onAddColumnChild: EmailCanvasProps['onAddColumnChild'];
  onInlineTextUpdate: (blockId: string, newText: string) => void;
}

function SortableBlock({
  block,
  theme,
  selected,
  onSelect,
  onAddColumnChild,
  onInlineTextUpdate,
}: SortableBlockProps) {
  const [writing, setWriting] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const isSelected = selected?.blockId === block.id && !selected.childId;
  const label = blockLabel(block.type);
  const written =
    block.type === 'heading' || block.type === 'text'
      ? block.text
      : block.type === 'button'
        ? block.label
        : block.type === 'callout'
          ? block.body
          : undefined;

  const editor =
    writing && written !== undefined ? (
      <TokenField
        className="fm-inline"
        label={label}
        autoFocus
        multiline={block.type === 'text' || block.type === 'callout'}
        value={written}
        onChange={(text) => onInlineTextUpdate(block.id, text)}
        onDone={() => setWriting(false)}
      />
    ) : undefined;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className={`fm-block ${isSelected ? 'is-selected' : ''}`}
      data-block-id={block.id}
      tabIndex={0}
      aria-label={`${label}. Press Enter to edit.`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ blockId: block.id });
        if (written !== undefined) setWriting(true);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.target !== e.currentTarget) return;
        e.preventDefault();
        onSelect({ blockId: block.id });
        if (written !== undefined) setWriting(true);
      }}
    >
      <button type="button" className="fm-grip" title="Drag to reorder" {...attributes} {...listeners} aria-label={`Reorder ${label}`}>
        <GripVertical size={16} />
      </button>
      <div className="fm-block-body">
        {block.type === 'columns' ? (
          <Columns
            block={block}
            theme={theme}
            selected={selected}
            onSelect={onSelect}
            onAdd={(side, type) => onAddColumnChild(block.id, side, type)}
          />
        ) : (
          renderBlockPreview(block, theme, editor)
        )}
      </div>
    </div>
  );
}

function InsertHere({ onPick, always }: { onPick: (type: BlockType) => void; always?: boolean }) {
  const { open, setOpen, wrap } = usePopover();
  return (
    <div className={`fm-insert ${open || always ? 'is-open' : ''}`} ref={wrap}>
      <button
        type="button"
        className="fm-insert-btn"
        aria-label="Add a block here"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Plus size={16} />
      </button>
      {open && (
        <div className="fm-insert-menu">
          {PALETTE_ITEMS.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              className="fm-tool"
              onClick={() => {
                onPick(type);
                setOpen(false);
              }}
            >
              <Icon size={18} strokeWidth={1.6} />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const EmailCanvas: React.FC<EmailCanvasProps> = ({
  doc,
  subject,
  preheader,
  selected,
  onSubjectChange,
  onPreheaderChange,
  onSelect,
  onInsertBlockAt,
  onAddColumnChild,
  onInlineTextUpdate,
}) => {
  const { setNodeRef: setCanvasDropRef, isOver } = useDroppable({ id: 'canvas-drop-zone' });
  const { theme } = doc;
  const header = doc.blocks.find((b) => b.type === 'header');
  const company = header?.type === 'header' ? header.brandName : '';
  const selectInbox = () => selected?.blockId !== INBOX && onSelect({ blockId: INBOX });

  return (
    <div className="fm-stage" style={{ backgroundColor: theme.backdropColor }} onClick={() => onSelect(null)}>
      <div className="fm-stage-inner" style={{ maxWidth: theme.contentWidth }} onClick={(e) => e.stopPropagation()}>
        <div
          className={`fm-inbox ${selected?.blockId === INBOX ? 'is-selected' : ''}`}
          onClick={selectInbox}
          onFocus={selectInbox}
        >
          <span className="fm-avatar" aria-hidden="true" style={{ backgroundColor: theme.brandColor }}>
            {/^[^{]/.test(company) ? company.charAt(0).toUpperCase() : 'A'}
          </span>
          <div>
            <TokenField
              className="fm-inline is-subject"
              label="Subject"
              placeholder="Add a subject"
              value={subject}
              onChange={onSubjectChange}
            />
            <TokenField
              className="fm-inline is-preheader"
              label="Preview text"
              placeholder="Add preview text"
              value={preheader}
              onChange={onPreheaderChange}
            />
          </div>
        </div>

        <div
          ref={setCanvasDropRef}
          className={`fm-sheet ${isOver ? 'is-over' : ''}`}
          style={{ backgroundColor: theme.canvasColor, '--r': `${theme.borderRadius}px` } as React.CSSProperties}
        >
          <SortableContext items={doc.blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
            {doc.blocks.map((block, idx) => (
              <React.Fragment key={block.id}>
                <SortableBlock
                  block={block}
                  theme={theme}
                  selected={selected}
                  onSelect={onSelect}
                  onAddColumnChild={onAddColumnChild}
                  onInlineTextUpdate={onInlineTextUpdate}
                />
                <InsertHere onPick={(type) => onInsertBlockAt(idx + 1, type)} />
              </React.Fragment>
            ))}
          </SortableContext>
          {doc.blocks.length === 0 && (
            <div className="fm-sheet-empty">
              <p>Add your first block</p>
              <InsertHere always onPick={(type) => onInsertBlockAt(0, type)} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
