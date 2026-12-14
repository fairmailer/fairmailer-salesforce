import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import {
  AlignLeft,
  Code2,
  Columns2,
  Heading,
  Image,
  LayoutTemplate,
  Minus,
  MousePointerClick,
  PanelBottom,
  Sparkles,
  SquareDashed,
  Table2,
} from 'lucide-react';
import type { BlockType } from '../types/template';

interface PaletteItemDef {
  type: BlockType;
  label: string;
  hint: string;
  group: 'Layout' | 'Content' | 'Transactional';
  icon: React.ReactNode;
}

export const PALETTE_ITEMS: PaletteItemDef[] = [
  { type: 'header', label: 'Header', hint: 'Brand logo & badge', group: 'Layout', icon: <LayoutTemplate size={16} /> },
  { type: 'columns', label: '2 Columns', hint: 'Responsive split', group: 'Layout', icon: <Columns2 size={16} /> },
  { type: 'divider', label: 'Divider', hint: 'Horizontal line', group: 'Layout', icon: <Minus size={16} /> },
  { type: 'spacer', label: 'Spacer', hint: 'Vertical gap', group: 'Layout', icon: <SquareDashed size={16} /> },
  { type: 'footer', label: 'Footer', hint: 'Address & links', group: 'Layout', icon: <PanelBottom size={16} /> },
  { type: 'heading', label: 'Heading', hint: 'H1 / H2 / H3 title', group: 'Content', icon: <Heading size={16} /> },
  { type: 'text', label: 'Text', hint: 'Rich paragraph', group: 'Content', icon: <AlignLeft size={16} /> },
  { type: 'button', label: 'CTA Button', hint: 'Outlook-safe VML', group: 'Content', icon: <MousePointerClick size={16} /> },
  { type: 'image', label: 'Image', hint: 'Responsive visual', group: 'Content', icon: <Image size={16} /> },
  { type: 'keyValue', label: 'Summary Table', hint: 'Order / Invoice rows', group: 'Transactional', icon: <Table2 size={16} /> },
  { type: 'callout', label: 'Callout / OTP', hint: 'Notice or code box', group: 'Transactional', icon: <Sparkles size={16} /> },
  { type: 'html', label: 'Custom HTML', hint: 'Raw email markup', group: 'Transactional', icon: <Code2 size={16} /> },
];

interface PaletteTileProps {
  item: PaletteItemDef;
  onAdd: (type: BlockType) => void;
}

const PaletteTile: React.FC<PaletteTileProps> = ({ item, onAdd }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${item.type}`,
    data: { fromPalette: true, blockType: item.type },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`fm-palette-tile ${isDragging ? 'is-dragging' : ''}`}
      onClick={() => onAdd(item.type)}
      title={`Click or drag to add ${item.label}`}
      data-block-type={item.type}
      {...listeners}
      {...attributes}
    >
      <span className="fm-palette-icon">{item.icon}</span>
      <span className="fm-palette-label">{item.label}</span>
      <span className="fm-palette-hint">{item.hint}</span>
    </button>
  );
};

interface BlocksPaletteProps {
  onAddBlock: (type: BlockType) => void;
}

export const BlocksPalette: React.FC<BlocksPaletteProps> = ({ onAddBlock }) => {
  const groups: Array<'Content' | 'Transactional' | 'Layout'> = [
    'Content',
    'Transactional',
    'Layout',
  ];

  return (
    <div className="fm-palette">
      <div className="fm-sidebar-intro">
        Drag any block onto the canvas or click to append.
      </div>
      {groups.map((group) => (
        <div key={group} className="fm-palette-group">
          <div className="fm-group-title">{group}</div>
          <div className="fm-palette-grid">
            {PALETTE_ITEMS.filter((i) => i.group === group).map((item) => (
              <PaletteTile key={item.type} item={item} onAdd={onAddBlock} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
