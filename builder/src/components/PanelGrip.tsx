import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const MIN = 280;
const MAX = 560;

/** Drag, or use the arrow keys, to resize the settings panel. The button hides it. */
export function PanelGrip({
  width,
  open,
  onWidth,
  onOpen,
}: {
  width: number;
  open: boolean;
  onWidth: (width: number) => void;
  onOpen: (open: boolean) => void;
}) {
  const drag = useRef({ x: 0, width });
  const resize = (next: number) => onWidth(Math.max(MIN, Math.min(MAX, next)));
  const label = open ? 'Hide settings panel' : 'Show settings panel';
  return (
    <div className="fm-panel-grip">
      {open && (
        <div
          role="separator"
          tabIndex={0}
          aria-label="Resize settings panel"
          aria-orientation="vertical"
          aria-valuemin={MIN}
          aria-valuemax={MAX}
          aria-valuenow={width}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.current = { x: e.clientX, width };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(drag.current.width - (e.clientX - drag.current.x));
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            resize(width + (e.key === 'ArrowLeft' ? 16 : -16));
          }}
        />
      )}
      <button type="button" aria-expanded={open} aria-label={label} title={label} onClick={() => onOpen(!open)}>
        {open ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>
    </div>
  );
}
