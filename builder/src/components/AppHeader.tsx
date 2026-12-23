import logo from '../assets/fairmailer-logo.png';
import type { ConnectionInfo } from '../types/template';

export type Page = 'templates' | 'automations' | 'brand';
const PAGES: [Page, string][] = [
  ['templates', 'Templates'],
  ['automations', 'Automations'],
  ['brand', 'Brand'],
];

export function Logo({ size = 32 }: { size?: number }) {
  return <img src={logo} alt="" width={size} height={size} />;
}

export function AppHeader({
  page,
  onPage,
  connection,
  checking,
  demo,
  onSetup,
}: {
  page: Page;
  onPage: (page: Page) => void;
  connection: ConnectionInfo | null;
  checking: boolean;
  demo: boolean;
  onSetup: () => void;
}) {
  const linked = connection?.connected && !connection.needsManageScope;
  const key = demo
    ? 'Local demo'
    : connection?.keyKind === 'test'
      ? 'Test key'
      : connection?.keyKind === 'live'
        ? 'Live key'
        : 'Connected';
  return (
    <header className="fm-header">
      <div className="fm-wordmark">
        <Logo />
        FairMailer
      </div>
      <nav aria-label="Main">
        {PAGES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="fm-btn"
            aria-current={page === id ? 'page' : undefined}
            onClick={() => onPage(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <button type="button" className="fm-btn fm-connection" onClick={onSetup}>
        <span className={`fm-status ${linked ? 'is-synced' : 'is-draft'}`}>
          <i />
          {!connection || (checking && !linked) ? 'Checking connection' : linked ? key : 'Not connected'}
        </span>
        {linked && typeof connection.remaining === 'number' && (
          <span>{connection.remaining.toLocaleString()} emails left</span>
        )}
      </button>
    </header>
  );
}
