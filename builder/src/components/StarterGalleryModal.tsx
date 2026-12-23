import { compileEmailHtml } from '../compiler/compileEmail';
import { STARTER_PRESETS, type StarterPreset } from '../data/starters';
import { Dialog, EmailThumb } from './ui';

const LABELS: Record<string, string> = {
  'order-confirmation': 'Order confirmation',
  'payment-receipt': 'Payment receipt',
  'welcome-onboarding': 'Welcome',
  'case-status-update': 'Case update',
  'verification-code': 'Verification code',
  blank: 'Blank',
};
const starters = STARTER_PRESETS.map((preset) => ({ preset, html: compileEmailHtml(preset.document()) }));

export function StarterGrid({ onSelect }: { onSelect: (preset: StarterPreset) => void }) {
  return (
    <div className="fm-starters">
      {starters.map(({ preset, html }) => (
        <button key={preset.id} type="button" className="fm-starter" data-starter-id={preset.id} onClick={() => onSelect(preset)}>
          <EmailThumb html={html} title={preset.name} />
          <strong>{LABELS[preset.id] || preset.name}</strong>
          <span>{preset.targetObject || 'No object'}</span>
        </button>
      ))}
    </div>
  );
}

export function StarterGalleryModal({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (preset: StarterPreset) => void;
}) {
  return (
    <Dialog wide title="New template" onClose={onClose}>
      <StarterGrid onSelect={onSelect} />
    </Dialog>
  );
}
