import logo from '../assets/fairmailer-logo.png';
import type { ConnectionInfo } from '../types/template';

export type Page = 'home' | 'templates' | 'automations' | 'send' | 'campaigns' | 'activity' | 'brand' | 'health';
const PAGES: [Page, string][] = [
  ['home', 'Home'],
  ['templates', 'Templates'],
  ['automations', 'Automations'],
  ['send', 'Bulk send'],
  ['activity', 'Activity'],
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
        {PAGES.filter(([id]) => id !== 'home' || !demo).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="fm-btn"
            aria-current={(page === 'campaigns' ? 'send' : page) === id ? 'page' : undefined}
            onClick={() => onPage(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <button type="button" className="fm-btn fm-connection"
        title={linked ? 'Open delivery health' : undefined}
        aria-current={page === 'health' ? 'page' : undefined}
        onClick={() => (linked ? onPage('health') : onSetup())}
      >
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
