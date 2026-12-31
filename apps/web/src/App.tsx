import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppShell } from './layouts/AppShell.js';
import { AgentsPage } from './pages/AgentsPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { DiscoverPage } from './pages/DiscoverPage.js';
import { LeaderboardPage } from './pages/LeaderboardPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { PaperTradingPage } from './pages/PaperTradingPage.js';
import { SystemStatusPage } from './pages/SystemStatusPage.js';
import { TokenDetailPage } from './pages/TokenDetailPage.js';

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setPath(nextPath);
    }
  };

  let page: ReactNode;
  const tokenMatch = path.match(/^\/tokens\/([^/]+)$/);
  if (tokenMatch) {
    const mintAddress = (() => {
      try { return decodeURIComponent(tokenMatch[1] ?? ''); }
      catch { return ''; }
    })();
    page = mintAddress
      ? <TokenDetailPage mintAddress={mintAddress} onBack={() => navigate('/discover')} />
      : <NotFoundPage onHome={() => navigate('/')} />;
  } else switch (path) {
    case '/': page = <DashboardPage />; break;
    case '/agents': page = <AgentsPage />; break;
    case '/paper-trading': page = <PaperTradingPage />; break;
    case '/discover': page = <DiscoverPage onNavigate={navigate} />; break;
    case '/leaderboard': page = <LeaderboardPage />; break;
    case '/system-status': page = <SystemStatusPage />; break;
    default: page = <NotFoundPage onHome={() => navigate('/')} />;
  }

  return <AppShell currentPath={path} onNavigate={navigate}>{page}</AppShell>;
}
