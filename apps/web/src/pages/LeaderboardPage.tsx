export function LeaderboardPage() {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PERFORMANCE / 04</p>
          <h1 className="page-title">Leaderboard</h1>
          <p className="page-description">Transparent evaluation by agent and prediction horizon.</p>
        </div>
        <span className="phase-label">PHASE 3</span>
      </div>
      <div className="empty-panel">
        <div className="empty-glyph">∑</div>
        <p className="eyebrow">NO EVALUATIONS PUBLISHED</p>
        <h2 className="mt-3 text-lg font-semibold text-slate-200">Scoring has not started</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
          Leaderboards will appear only after immutable predictions have been recorded and their
          evaluation horizons have closed. No placeholder scores are shown.
        </p>
      </div>
    </div>
  );
}
