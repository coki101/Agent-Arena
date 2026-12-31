import { InfrastructureStatus } from '../components/InfrastructureStatus.js';

export function SystemStatusPage() {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPERATIONS / 05</p>
          <h1 className="page-title">System Status</h1>
          <p className="page-description">Live API and D1 checks, plus persisted provider health, request budgets, and ingestion telemetry.</p>
        </div>
        <span className="phase-label">RUNTIME TELEMETRY</span>
      </div>
      <InfrastructureStatus detailed />
      <div className="panel mt-5 p-5">
        <h2 className="section-title">Availability semantics</h2>
        <div className="mt-4 space-y-3 text-sm leading-6 text-slate-400">
          <p><strong className="text-slate-200">API:</strong> a successful response confirms the Worker handled the request.</p>
          <p><strong className="text-slate-200">Database:</strong> healthy only after a real prepared SELECT query returns the expected value.</p>
          <p><strong className="text-slate-200">Workers AI:</strong> the page reports whether the binding is configured. It does not run inference or claim model availability.</p>
          <p><strong className="text-slate-200">Providers:</strong> health and quota indicators come from persisted D1 telemetry. Helius is optional and reports missing credentials separately from outages.</p>
        </div>
      </div>
    </div>
  );
}
