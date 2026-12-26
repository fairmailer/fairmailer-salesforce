import { useMemo } from 'react';
import { compileEmailHtml } from '../compiler/compileEmail';
import type { StarterPreset } from '../data/starters';
import { choices, type Focus } from '../state/personalization';
import { Dialog, EmailThumb } from './ui';

const LABELS: Record<string, string> = {
  'order-confirmation': 'Order confirmation',
  'payment-receipt': 'Payment receipt',
  'welcome-onboarding': 'Welcome',
  'case-status-update': 'Case update',
  'verification-code': 'Verification code',
  'npsp-donation-receipt': 'Donation receipt for NPSP',
  'afnp-gift-receipt': 'Gift receipt for Agentforce Nonprofit',
  'annual-household-statement': 'Household giving statement',
  'npsp-year-end-tax-statement': 'Year-end tax statement',
  'staffing-job-redeploy-alert': 'Placement follow-up',
  'warm-welcome': 'Warm welcome',
  'monthly-newsletter': 'Newsletter',
  'event-invitation': 'Event invitation',
  'happy-birthday': 'Happy birthday',
  blank: 'Blank',
};
export const starterName = (preset: StarterPreset) => LABELS[preset.id] || preset.name;

export function StarterGrid({
  starters,
  onSelect,
}: {
  starters: StarterPreset[];
  onSelect: (preset: StarterPreset) => void;
}) {
  const cards = useMemo(
    () => starters.map((preset) => ({ preset, html: compileEmailHtml(preset.document()) })),
    [starters],
  );
  return (
    <div className="fm-starters">
      {cards.map(({ preset, html }, i) => (
        <button key={preset.id} type="button" className="fm-starter" data-starter-id={preset.id} onClick={() => onSelect(preset)}>
          <EmailThumb html={html} title={preset.name} lazy={i > 7} />
          <strong>{starterName(preset)}</strong>
          <span>{preset.targetObject || 'No object'}</span>
        </button>
      ))}
    </div>
  );
}

export function FocusLine({ focus, onChange }: { focus?: Focus; onChange: () => void }) {
  const chosen = choices.find((c) => c.id === focus);
  return (
    <p className="fm-focus-line">
      {chosen && chosen.id !== 'other' ? `${chosen.name} examples come first.` : 'Looking for something else?'}{' '}
      <button type="button" className="fm-link" onClick={onChange}>
        Change examples
      </button>
    </p>
  );
}

export function StarterGalleryModal({
  starters,
  focus,
  onChangeFocus,
  onClose,
  onSelect,
}: {
  starters: StarterPreset[];
  focus?: Focus;
  onChangeFocus: () => void;
  onClose: () => void;
  onSelect: (preset: StarterPreset) => void;
}) {
  return (
    <Dialog wide title="New template" onClose={onClose}>
      <FocusLine focus={focus} onChange={onChangeFocus} />
      <StarterGrid starters={starters} onSelect={onSelect} />
    </Dialog>
  );
}
