export function DiscoverPage() {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">RESEARCH / 03</p>
          <h1 className="page-title">Discover</h1>
          <p className="page-description">The bounded Solana token universe and its market observations.</p>
        </div>
        <span className="phase-label">PHASE 1</span>
      </div>
      <div className="empty-panel">
        <div className="empty-glyph">⌕</div>
        <p className="eyebrow">DATA INGESTION NOT CONNECTED</p>
        <h2 className="mt-3 text-lg font-semibold text-slate-200">No token candidates yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
          Discovery will be available after public market-data adapters, validation rules, and D1
          persistence are implemented in Phase 1.
        </p>
      </div>
    </div>
  );
}
