interface NotFoundPageProps {
  onHome: () => void;
}

export function NotFoundPage({ onHome }: NotFoundPageProps) {
  return (
    <div className="empty-panel page-enter">
      <div className="eyebrow">ROUTE NOT FOUND</div>
      <p className="mt-4 text-6xl font-semibold tracking-tight text-white">404</p>
      <p className="mt-3 text-sm text-slate-400">This page is not part of the Agent Arena workspace.</p>
      <button className="primary-button mt-6" onClick={onHome}>Return to Dashboard</button>
    </div>
  );
}
