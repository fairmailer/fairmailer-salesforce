import { useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { fieldLabel } from '../data/fieldLabels';
import { CopyButton, Dialog } from './ui';

interface UseInFlowModalProps {
  slug: string;
  targetObject: string;
  detectedVariables: string[];
  sampleValues: Record<string, string>;
  lexOrigin?: string;
  onClose: () => void;
}

export function UseInFlowModal({
  slug,
  targetObject,
  detectedVariables,
  sampleValues,
  lexOrigin,
  onClose,
}: UseInFlowModalProps) {
  const { auto, custom, json } = useMemo(() => {
    const prefix = targetObject ? `${targetObject.toLowerCase()}.` : '';
    const isAuto = (v: string) => Boolean(prefix) && v.toLowerCase().startsWith(prefix);
    const rest = detectedVariables.filter((v) => !isAuto(v));
    return {
      auto: detectedVariables.filter(isAuto),
      custom: rest,
      json: JSON.stringify(Object.fromEntries(rest.map((v) => [v, sampleValues[v] || `value_for_${v}`])), null, 2),
    };
  }, [detectedVariables, targetObject, sampleValues]);

  const inputs = [
    ['Template ID', slug],
    ...(targetObject ? [['Record ID', '{!$Record.Id}']] : []),
    ['Idempotency key, as a formula', `{!$Record.Id} & "-${slug}"`],
  ];
  return (
    <Dialog
      title="Use in Flow"
      onClose={onClose}
      footer={
        <>
          {lexOrigin && (
            <a className="fm-btn" href={`${lexOrigin}/lightning/setup/Flows/home`} target="_blank" rel="noopener noreferrer">
              Open Flows <ExternalLink size={15} />
            </a>
          )}
          <button type="button" className="fm-btn fm-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <p>
        In Flow Builder, add <b>Send Transactional Email</b> to an asynchronous path, then paste these values.
      </p>
      <div className="fm-copies">
        {inputs.map(([label, value]) => (
          <div key={label}>
            <div>
              <span>{label}</span>
              <code>{value}</code>
            </div>
            <CopyButton value={value} />
          </div>
        ))}
        {custom.length > 0 && (
          <div>
            <div>
              <span>Template Variables (JSON)</span>
              <pre tabIndex={0}>{json}</pre>
            </div>
            <CopyButton value={json} />
          </div>
        )}
      </div>
      {auto.length > 0 && (
        <p>
          Filled in from the {targetObject}:{' '}
          {auto.map((v) => (
            <span key={v} className="fm-token" title={v}>
              {fieldLabel(v)}
            </span>
          ))}
        </p>
      )}
    </Dialog>
  );
}
