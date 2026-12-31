import type { ReactNode } from 'react';

interface AppShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: ReactNode;
}

const navigation = [
  { href: '/', label: 'Dashboard', code: '01' },
  { href: '/agents', label: 'Agents', code: '02' },
  { href: '/discover', label: 'Discover', code: '03' },
  { href: '/leaderboard', label: 'Leaderboard', code: '04' },
  { href: '/system-status', label: 'System Status', code: '05' },
];

export function AppShell({ currentPath, onNavigate, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand-lockup"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            onNavigate('/');
          }}
        >
          <span className="brand-mark">A</span>
          <span>
            <span className="block text-sm font-bold tracking-[0.18em] text-white">AGENT</span>
            <span className="block text-xs tracking-[0.34em] text-cyan-300">ARENA</span>
          </span>
        </a>
        <div className="sidebar-rule" />
        <p className="eyebrow px-3 pb-3">WORKSPACE</p>
        <nav className="nav-list" aria-label="Main navigation">
          {navigation.map((item) => {
            const active = currentPath === item.href || (item.href === '/discover' && currentPath.startsWith('/tokens/'));
            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={'nav-link' + (active ? ' nav-link-active' : '')}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(item.href);
                }}
              >
                <span className="nav-code">{item.code}</span>
                <span>{item.label}</span>
                {active && <span className="nav-indicator" />}
              </a>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="paper-tag"><span /> PAPER ENVIRONMENT</div>
          <p className="mt-3 text-xs leading-5 text-slate-600">
            Research and evaluation only. No wallet access or trade execution.
          </p>
          <p className="mt-6 text-[10px] tracking-[0.18em] text-slate-700">BUILD 0.1.0 · PHASE 1</p>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div>
            <span className="eyebrow">RESEARCH CONSOLE</span>
            <span className="topbar-divider">/</span>
            <span className="text-xs text-slate-400">SOLANA · AGENT INTELLIGENCE</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="live-dot" />
            <span>MARKET DATA FOUNDATION</span>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
