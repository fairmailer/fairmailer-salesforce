import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { applySampleValues } from '../compiler/compileEmail';
import type {
  BlockType,
  ColumnChildBlock,
  ColumnsBlock,
  EmailBlock,
  EmailDocument,
  EmailTheme,
  MergeFieldOption,
} from '../types/template';
import { MergeFieldPopover } from './MergeFieldPopover';

export interface SelectedTarget {
  blockId: string;
  columnSide?: 'left' | 'right';
  childId?: string;
}

interface EmailCanvasProps {
  doc: EmailDocument;
  subject: string;
  preheader: string;
  fields: MergeFieldOption[];
  selected: SelectedTarget | null;
  sampleValues?: Record<string, string>;
  onSubjectChange: (val: string) => void;
  onPreheaderChange: (val: string) => void;
  onSelect: (target: SelectedTarget | null) => void;
  onMoveBlock: (id: string, dir: -1 | 1) => void;
  onDuplicateBlock: (id: string) => void;
  onDeleteBlock: (id: string) => void;
  onInsertBlockAt: (index: number, type: BlockType) => void;
  onAddColumnChild: (parentId: string, side: 'left' | 'right', type: ColumnChildBlock['type']) => void;
  onDeleteColumnChild: (parentId: string, side: 'left' | 'right', childId: string) => void;
  onInlineTextUpdate: (blockId: string, newText: string) => void;
  onRegisterActiveInput: (inserter: (token: string) => void) => void;
}

function renderBlockPreview(
  block: EmailBlock,
  theme: EmailTheme,
  sampleValues?: Record<string, string>
): React.ReactNode {
  const txt = (s: string) => applySampleValues(s, sampleValues, false);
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
              src={txt(block.logoUrl)}
              alt={txt(block.brandName)}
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
            {txt(block.text) || 'Heading'}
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
          {txt(block.text) || 'Text paragraph'}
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
            {txt(block.label) || 'Button'}
          </span>
        </div>
      );
    case 'image':
      return (
        <div style={{ ...style, textAlign: block.align }}>
          <img
            src={txt(block.src)}
            alt={txt(block.alt)}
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
              {txt(block.body)}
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
            fontSize: 10,
            color: '#94a3b8',
          }}
        >
          Spacer ({block.height}px)
        </div>
      );
    case 'html':
      return (
        <div style={style}>
          <div className="fm-html-block-badge">Custom HTML</div>
          <pre className="fm-html-block-code">{txt(block.html)}</pre>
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
          {block.note && <div>{txt(block.note)}</div>}
          {block.linkLabel && (
            <div style={{ textDecoration: 'underline' }}>{txt(block.linkLabel)}</div>
          )}
        </div>
      );
    case 'columns':
      return null;
  }
}

interface SortableBlockRowProps {
  block: EmailBlock;
  index: number;
  total: number;
  theme: EmailTheme;
  selected: SelectedTarget | null;
  sampleValues?: Record<string, string>;
  onSelect: (target: SelectedTarget) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onAddColumnChild: (parentId: string, side: 'left' | 'right', type: ColumnChildBlock['type']) => void;
  onDeleteColumnChild: (parentId: string, side: 'left' | 'right', childId: string) => void;
  onInlineTextUpdate: (blockId: string, newText: string) => void;
}

const SortableBlockRow: React.FC<SortableBlockRowProps> = ({
  block,
  index,
  total,
  theme,
  selected,
  sampleValues,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
  onAddColumnChild,
  onDeleteColumnChild,
  onInlineTextUpdate,
}) => {
  const [editingInline, setEditingInline] = useState(false);
  const [inlineDraft, setInlineDraft] = useState('');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  });

  const isSelected = selected?.blockId === block.id && !selected?.childId;
  const canInlineEdit = block.type === 'heading' || block.type === 'text';

  const startInlineEdit = (e: React.MouseEvent) => {
    if (!canInlineEdit) return;
    e.stopPropagation();
    setInlineDraft(block.text);
    setEditingInline(true);
    onSelect({ blockId: block.id });
  };

  const commitInlineEdit = () => {
    setEditingInline(false);
    if (canInlineEdit && inlineDraft !== block.text) {
      onInlineTextUpdate(block.id, inlineDraft);
    }
  };

  const rowStyle: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  };

  const renderColumnsInteractive = (colBlock: ColumnsBlock) => {
    const ratio =
      colBlock.ratio === '33-67'
        ? '1fr 2fr'
        : colBlock.ratio === '67-33'
          ? '2fr 1fr'
          : '1fr 1fr';
    const pad = `${colBlock.padding.top}px ${colBlock.padding.right}px ${colBlock.padding.bottom}px ${colBlock.padding.left}px`;

    const renderSide = (side: 'left' | 'right', items: ColumnChildBlock[]) => (
      <div className="fm-col-slot">
        {items.map((child) => {
          const childSelected =
            selected?.blockId === colBlock.id &&
            selected?.columnSide === side &&
            selected?.childId === child.id;
          return (
            <div
              key={child.id}
              className={`fm-col-child ${childSelected ? 'is-selected' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ blockId: colBlock.id, columnSide: side, childId: child.id });
              }}
            >
              {renderBlockPreview(child, theme, sampleValues)}
              {childSelected && (
                <button
                  type="button"
                  className="fm-col-child-del"
                  title="Remove column block"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteColumnChild(colBlock.id, side, child.id);
                  }}
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          );
        })}
        <div className="fm-col-add-bar">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddColumnChild(colBlock.id, side, 'text');
            }}
          >
            + Text
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddColumnChild(colBlock.id, side, 'button');
            }}
          >
            + Button
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddColumnChild(colBlock.id, side, 'image');
            }}
          >
            + Image
          </button>
        </div>
      </div>
    );

    return (
      <div style={{ padding: pad, display: 'grid', gridTemplateColumns: ratio, gap: colBlock.gap }}>
        {renderSide('left', colBlock.leftBlocks)}
        {renderSide('right', colBlock.rightBlocks)}
      </div>
    );
  };

  return (
    <div
      ref={setNodeRef}
      style={rowStyle}
      className={`fm-canvas-block ${isSelected ? 'is-selected' : ''}`}
      data-block-id={block.id}
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ blockId: block.id });
      }}
      onDoubleClick={startInlineEdit}
    >
      <div className="fm-block-toolbar" onClick={(e) => e.stopPropagation()}>
        <span className="fm-block-tag">{block.type}</span>
        <button
          type="button"
          className="fm-tb-btn fm-drag-handle"
          title="Drag to reorder"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={13} />
        </button>
        <button
          type="button"
          className="fm-tb-btn"
          disabled={index === 0}
          title="Move up"
          onClick={() => onMove(block.id, -1)}
        >
          <ArrowUp size={13} />
        </button>
        <button
          type="button"
          className="fm-tb-btn"
          disabled={index === total - 1}
          title="Move down"
          onClick={() => onMove(block.id, 1)}
        >
          <ArrowDown size={13} />
        </button>
        <button
          type="button"
          className="fm-tb-btn"
          title="Duplicate"
          onClick={() => onDuplicate(block.id)}
        >
          <Copy size={13} />
        </button>
        <button
          type="button"
          className="fm-tb-btn is-danger"
          title="Delete block"
          onClick={() => onDelete(block.id)}
        >
          <Trash2 size={13} />
        </button>
      </div>

      {editingInline && canInlineEdit ? (
        <div
          style={{
            padding: `${block.padding.top}px ${block.padding.right}px ${block.padding.bottom}px ${block.padding.left}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {block.type === 'heading' ? (
            <input
              type="text"
              className="fm-inline-edit-input"
              value={inlineDraft}
              autoFocus
              onChange={(e) => setInlineDraft(e.target.value)}
              onBlur={commitInlineEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  e.preventDefault();
                  commitInlineEdit();
                }
              }}
            />
          ) : (
            <textarea
              className="fm-inline-edit-textarea"
              rows={4}
              value={inlineDraft}
              autoFocus
              onChange={(e) => setInlineDraft(e.target.value)}
              onBlur={commitInlineEdit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  commitInlineEdit();
                }
              }}
            />
          )}
        </div>
      ) : block.type === 'columns' ? (
        renderColumnsInteractive(block)
      ) : (
        renderBlockPreview(block, theme, sampleValues)
      )}
    </div>
  );
};

export const EmailCanvas: React.FC<EmailCanvasProps> = ({
  doc,
  subject,
  preheader,
  fields,
  selected,
  sampleValues,
  onSubjectChange,
  onPreheaderChange,
  onSelect,
  onMoveBlock,
  onDuplicateBlock,
  onDeleteBlock,
  onInsertBlockAt,
  onAddColumnChild,
  onDeleteColumnChild,
  onInlineTextUpdate,
  onRegisterActiveInput,
}) => {
  const [quickAddIdx, setQuickAddIdx] = useState<number | null>(null);
  const { setNodeRef: setCanvasDropRef, isOver } = useDroppable({ id: 'canvas-drop-zone' });

  const quickTypes: Array<{ type: BlockType; label: string }> = [
    { type: 'heading', label: 'Heading' },
    { type: 'text', label: 'Text' },
    { type: 'button', label: 'Button' },
    { type: 'keyValue', label: 'Summary' },
    { type: 'callout', label: 'Callout' },
    { type: 'columns', label: '2 Cols' },
    { type: 'divider', label: 'Divider' },
  ];

  return (
    <div
      className="fm-canvas-stage"
      style={{ backgroundColor: doc.theme.backdropColor }}
      onClick={() => {
        onSelect(null);
        setQuickAddIdx(null);
      }}
    >
      <div className="fm-envelope-card" onClick={(e) => e.stopPropagation()}>
        <div className="fm-envelope-row">
          <label htmlFor="fm-subject-input">Subject</label>
          <div className="fm-input-with-merge">
            <input
              id="fm-subject-input"
              type="text"
              value={subject}
              placeholder="Order #{{Order.OrderNumber}} confirmed"
              onFocus={() => onRegisterActiveInput((tok) => onSubjectChange(`${subject}${tok}`))}
              onChange={(e) => onSubjectChange(e.target.value)}
            />
            <MergeFieldPopover
              fields={fields}
              onInsert={(tok) => onSubjectChange(`${subject}${tok}`)}
              title="Insert merge field into Subject"
            />
          </div>
        </div>
        <div className="fm-envelope-row">
          <label htmlFor="fm-preheader-input">Preheader</label>
          <div className="fm-input-with-merge">
            <input
              id="fm-preheader-input"
              type="text"
              value={preheader}
              placeholder="Optional inbox preview text..."
              onFocus={() => onRegisterActiveInput((tok) => onPreheaderChange(`${preheader}${tok}`))}
              onChange={(e) => onPreheaderChange(e.target.value)}
            />
            <MergeFieldPopover
              fields={fields}
              onInsert={(tok) => onPreheaderChange(`${preheader}${tok}`)}
              title="Insert merge field into Preheader"
            />
          </div>
        </div>
      </div>

      <div
        ref={setCanvasDropRef}
        className={`fm-email-sheet ${isOver ? 'is-drop-over' : ''}`}
        style={{
          width: doc.theme.contentWidth,
          backgroundColor: doc.theme.canvasColor,
          borderRadius: doc.theme.borderRadius,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <SortableContext items={doc.blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          {doc.blocks.length === 0 ? (
            <div className="fm-empty-canvas">
              Drop a block here or click <strong>+ Add block</strong> below to start designing.
            </div>
          ) : (
            doc.blocks.map((block, idx) => (
              <React.Fragment key={block.id}>
                <SortableBlockRow
                  block={block}
                  index={idx}
                  total={doc.blocks.length}
                  theme={doc.theme}
                  selected={selected}
                  sampleValues={sampleValues}
                  onSelect={onSelect}
                  onMove={onMoveBlock}
                  onDuplicate={onDuplicateBlock}
                  onDelete={onDeleteBlock}
                  onAddColumnChild={onAddColumnChild}
                  onDeleteColumnChild={onDeleteColumnChild}
                  onInlineTextUpdate={onInlineTextUpdate}
                />
                <div className="fm-insert-divider">
                  <button
                    type="button"
                    className="fm-insert-btn"
                    title="Insert block here"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickAddIdx(quickAddIdx === idx + 1 ? null : idx + 1);
                    }}
                  >
                    <Plus size={12} />
                  </button>
                  {quickAddIdx === idx + 1 && (
                    <div className="fm-quick-insert-menu" onClick={(e) => e.stopPropagation()}>
                      {quickTypes.map((qt) => (
                        <button
                          key={qt.type}
                          type="button"
                          onClick={() => {
                            onInsertBlockAt(idx + 1, qt.type);
                            setQuickAddIdx(null);
                          }}
                        >
                          {qt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </React.Fragment>
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
};
