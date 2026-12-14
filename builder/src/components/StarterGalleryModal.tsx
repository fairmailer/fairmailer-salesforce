import React from 'react';
import { Sparkles, X } from 'lucide-react';
import { STARTER_PRESETS, type StarterPreset } from '../data/starters';

interface StarterGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (preset: StarterPreset) => void;
}

export const StarterGalleryModal: React.FC<StarterGalleryModalProps> = ({
  open,
  onClose,
  onSelect,
}) => {
  if (!open) return null;

  return (
    <div className="fm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Choose a starter template">
      <div className="fm-modal fm-modal-wide">
        <div className="fm-modal-header">
          <div>
            <h2>Create Email Template</h2>
            <p>Pick a battle-tested Salesforce transactional layout or start blank.</p>
          </div>
          <button type="button" className="fm-btn fm-btn-ghost fm-btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="fm-starter-grid">
          {STARTER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="fm-starter-card"
              data-starter-id={preset.id}
              onClick={() => onSelect(preset)}
            >
              <div className="fm-starter-banner" style={{ borderTopColor: preset.accentColor }}>
                <span className="fm-badge" style={{ color: preset.accentColor, backgroundColor: `${preset.accentColor}16` }}>
                  {preset.category}
                </span>
                <span className="fm-starter-obj">{preset.targetObject}</span>
              </div>
              <div className="fm-starter-title">
                <Sparkles size={14} style={{ color: preset.accentColor }} />
                {preset.name}
              </div>
              <p className="fm-starter-desc">{preset.description}</p>
              <div className="fm-starter-subject">Subject: {preset.subject}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
