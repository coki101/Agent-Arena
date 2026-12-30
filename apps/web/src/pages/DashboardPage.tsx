import { AGENT_CATALOG } from '@agent-arena/shared';
import { InfrastructureStatus } from '../components/InfrastructureStatus.js';

export function DashboardPage() {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">OVERVIEW / 00</p>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-description">
            Infrastructure overview for the Agent Arena paper-research environment.
          </p>
        </div>
        <span className="phase-label">PHASE 0 · FOUNDATION</span>
      </div>

      <section className="hero-panel mb-6">
        <div className="hero-grid">
          <div>
            <p className="eyebrow text-cyan-300">SYSTEM INITIALIZATION</p>
            <h2 className="mt-3 max-w-xl text-2xl font-semibold leading-tight text-white sm:text-3xl">
              Five independent agents. One transparent research arena.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-400">
              The foundation is being assembled. Market ingestion, agent execution, and prediction
              scoring are not active in this phase.
            </p>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
            <span className="orbit-core">AA</span>
            <span className="orbit-node node-one" />
            <span className="orbit-node node-two" />
            <span className="orbit-node node-three" />
          </div>
        </div>
      </section>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="section-title">Infrastructure</h2>
        <span className="eyebrow">LIVE CHECK · 30S INTERVAL</span>
      </div>
      <InfrastructureStatus />

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">Agent catalogue</h2>
          <span className="text-xs text-slate-500">{AGENT_CATALOG.length} definitions registered</span>
        </div>
        <div className="panel divide-y divide-white/[0.06]">
          {AGENT_CATALOG.map((agent, index) => (
            <div className="flex items-center gap-4 px-4 py-4 sm:px-5" key={agent.id}>
              <span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold tracking-wide text-slate-100">{agent.name}</p>
                <p className="mt-1 truncate text-xs text-slate-500">{agent.description}</p>
              </div>
              <span className="status-pill status-pending"><span className="status-dot" />Pending</span>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-8 border-t border-white/[0.06] pt-4 text-xs leading-5 text-slate-600">
        No market metrics, predictions, returns, or agent activity are displayed until their
        underlying systems are implemented and verified.
      </p>
    </div>
  );
}
