import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ConnectionInfo } from '../types/template';

interface SetupGuideModalProps {
  open: boolean;
  lexOrigin?: string;
  connection: ConnectionInfo | null;
  onRefreshConnection: () => Promise<void>;
  onClose: () => void;
}

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({
  open,
  lexOrigin,
  connection,
  onRefreshConnection,
  onClose,
}) => {
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  if (!open) return null;

  const copyText = (val: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopied(val);
    window.setTimeout(() => setCopied((curr) => (curr === val ? null : curr)), 1400);
  };

  const handleVerify = async () => {
    setChecking(true);
    try {
      await onRefreshConnection();
    } finally {
      setChecking(false);
    }
  };

  const namedCredUrl = lexOrigin ? `${lexOrigin}/lightning/setup/NamedCredential/home` : '';
  const permSetsUrl = lexOrigin ? `${lexOrigin}/lightning/setup/PermSets/home` : '';

  return (
    <div className="fm-modal-backdrop" role="dialog" aria-modal="true" aria-label="FairMailer Salesforce Setup Guide">
      <div className="fm-modal fm-modal-wide">
        <div className="fm-modal-header">
          <div>
            <h2>Connect Salesforce to FairMailer</h2>
            <p>
              Your API key stays encrypted inside Salesforce External Credentials — never stored in Apex, Flow, or logs.
            </p>
          </div>
          <button type="button" className="fm-btn fm-btn-ghost fm-btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="fm-modal-body">
          <div className={`fm-alert ${connection?.connected ? 'is-success' : 'is-error'}`}>
            {connection?.connected ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <div>
              {connection?.connected ? (
                <>
                  <strong>Connected!</strong> Plan: <strong>{connection.plan || 'Active'}</strong>
                  {typeof connection.remaining === 'number' && typeof connection.limit === 'number'
                    ? ` · ${connection.remaining.toLocaleString()} / ${connection.limit.toLocaleString()} emails remaining`
                    : ''}
                  {connection.domains.length > 0 && (
                    <div className="fm-setup-domains">
                      Verified domains:{' '}
                      {connection.domains
                        .filter((d) => d.status === 'verified')
                        .map((d) => d.domain)
                        .join(', ') || 'None verified yet (you can still test with onboarding@fairmailer.com)'}
                    </div>
                  )}
                </>
              ) : connection?.needsManageScope ? (
                <>
                  <strong>Send-only key detected.</strong> To sync templates &amp; check domains from this Studio, create a{' '}
                  <code>manage</code> scope key in FairMailer.
                </>
              ) : (
                <>
                  <strong>Not connected yet.</strong> Complete the 3 quick steps below (takes ~60 seconds).
                </>
              )}
            </div>
          </div>

          <div className="fm-setup-steps">
            <div className="fm-setup-step">
              <div className="fm-step-num">1</div>
              <div className="fm-step-body">
                <h3>
                  <KeyRound size={14} /> Create a FairMailer API Key
                </h3>
                <p>
                  Open FairMailer Dashboard and create an API key with <strong>manage</strong> scope (recommended for template sync + Flow sending) or <strong>send</strong> scope (Flow-only).
                </p>
                <a
                  className="fm-btn fm-btn-secondary fm-btn-sm"
                  href="https://fairmailer.com/dashboard/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open FairMailer API Keys <ExternalLink size={12} />
                </a>
              </div>
            </div>

            <div className="fm-setup-step">
              <div className="fm-step-num">2</div>
              <div className="fm-step-body">
                <h3>
                  <ShieldCheck size={14} /> Save the Key in External Credentials
                </h3>
                <p>
                  In Salesforce Setup → <strong>Named Credentials → External Credentials → FairMailer → Principals → FairMailer → Edit</strong>, add an Authentication Parameter:
                </p>
                <div className="fm-copy-row">
                  <span>Parameter Name:</span>
                  <code>ApiKey</code>
                  <button
                    type="button"
                    className="fm-btn fm-btn-ghost fm-btn-sm"
                    onClick={() => copyText('ApiKey')}
                  >
                    {copied === 'ApiKey' ? <Check size={12} /> : <Copy size={12} />}{' '}
                    {copied === 'ApiKey' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                {namedCredUrl && (
                  <a
                    className="fm-btn fm-btn-secondary fm-btn-sm"
                    href={namedCredUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open External Credentials in Setup <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>

            <div className="fm-setup-step">
              <div className="fm-step-num">3</div>
              <div className="fm-step-body">
                <h3>Grant External Credential Principal Access</h3>
                <p>
                  Open Permission Sets <strong>FairMailer Admin</strong> (and <strong>FairMailer Send</strong> for Flow users) → <strong>External Credential Principal Access → Edit</strong> → add{' '}
                  <code>FairMailer - FairMailer</code>.
                </p>
                {permSetsUrl && (
                  <a
                    className="fm-btn fm-btn-secondary fm-btn-sm"
                    href={permSetsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Permission Sets in Setup <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="fm-modal-footer">
            <button type="button" className="fm-btn fm-btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="fm-btn fm-btn-primary"
              disabled={checking}
              onClick={() => void handleVerify()}
            >
              <RefreshCw size={13} /> {checking ? 'Checking...' : 'Verify Connection'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
