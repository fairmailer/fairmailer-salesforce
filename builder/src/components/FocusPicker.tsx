import { choices, type Focus } from '../state/personalization';
import { Dialog } from './ui';

function Options({ focus, onChoose }: { focus?: Focus; onChoose: (next: Focus) => void }) {
  return (
    <div className="fm-choices">
      {choices.map(({ id, name, detail }) => (
        <button key={id} type="button" aria-pressed={focus === id} onClick={() => onChoose(id)}>
          <strong>{name}</strong>
          <span>{detail}</span>
        </button>
      ))}
    </div>
  );
}

export function FocusDialog({
  focus,
  onChoose,
  onClose,
}: {
  focus?: Focus;
  onChoose: (next: Focus) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title="Which examples come first?"
      onClose={onClose}
      footer={
        <button type="button" className="fm-btn" onClick={() => onChoose('auto')}>
          Use what fits my org
        </button>
      }
    >
      <Options focus={focus} onChoose={onChoose} />
    </Dialog>
  );
}

