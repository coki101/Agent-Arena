import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppShell } from './layouts/AppShell.js';
import { AgentsPage } from './pages/AgentsPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { DiscoverPage } from './pages/DiscoverPage.js';
import { LeaderboardPage } from './pages/LeaderboardPage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';
import { SystemStatusPage } from './pages/SystemStatusPage.js';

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
  switch (path) {
    case '/':
      page = <DashboardPage />;
      break;
    case '/agents':
      page = <AgentsPage />;
      break;
    case '/discover':
      page = <DiscoverPage />;
      break;
    case '/leaderboard':
      page = <LeaderboardPage />;
      break;
    case '/system-status':
      page = <SystemStatusPage />;
      break;
    default:
      page = <NotFoundPage onHome={() => navigate('/')} />;
  }

  return (
    <AppShell currentPath={path} onNavigate={navigate}>
      {page}
    </AppShell>
  );
}
