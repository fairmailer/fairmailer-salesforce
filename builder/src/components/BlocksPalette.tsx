import { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import {
  AlignLeft,
  Code2,
  Columns2,
  Heading,
  Image,
  Minus,
  MoveVertical,
  PanelBottom,
  PanelTop,
  RectangleHorizontal,
  ScanText,
  ShoppingCart,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import type { BlockType } from '../types/template';

interface PaletteItem {
  type: BlockType;
  label: string;
  icon: LucideIcon;
}

export const PALETTE_ITEMS: PaletteItem[] = [
  { type: 'heading', label: 'Heading', icon: Heading },
  { type: 'text', label: 'Text', icon: AlignLeft },
  { type: 'button', label: 'Button', icon: RectangleHorizontal },
  { type: 'image', label: 'Image', icon: Image },
  { type: 'keyValue', label: 'Table', icon: Table2 },
  { type: 'callout', label: 'Callout', icon: ScanText },
  { type: 'columns', label: 'Columns', icon: Columns2 },
  { type: 'items', label: 'Products', icon: ShoppingCart },
  { type: 'header', label: 'Header', icon: PanelTop },
  { type: 'footer', label: 'Footer', icon: PanelBottom },
  { type: 'divider', label: 'Divider', icon: Minus },
  { type: 'spacer', label: 'Spacer', icon: MoveVertical },
  { type: 'html', label: 'HTML', icon: Code2 },
];
const COMMON = 8;

export const blockLabel = (type: BlockType) => PALETTE_ITEMS.find((i) => i.type === type)?.label ?? type;

function Tile({ item, onAdd }: { item: PaletteItem; onAdd: (type: BlockType) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${item.type}`,
    data: { fromPalette: true, blockType: item.type },
  });
  const Icon = item.icon;
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`fm-tool ${isDragging ? 'is-dragging' : ''}`}
      title={`Click to add, or drag into place`}
      data-block-type={item.type}
      {...listeners}
      {...attributes}
      onClick={() => onAdd(item.type)}
    >
      <Icon size={20} strokeWidth={1.6} />
      {item.label}
    </button>
  );
}

export function BlocksPalette({ onAddBlock }: { onAddBlock: (type: BlockType) => void }) {
  const [more, setMore] = useState(false);
  return (
    <aside className="fm-rail" aria-label="Add a block">
      {PALETTE_ITEMS.slice(0, more ? undefined : COMMON).map((item) => (
        <Tile key={item.type} item={item} onAdd={onAddBlock} />
      ))}
      <button type="button" className="fm-tool is-more" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? 'Less' : 'More'}
      </button>
    </aside>
  );
}
