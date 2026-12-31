import { useEffect, useMemo, useState } from 'react';
import type { Agent, AgentSignal, SystemStatus } from '@agent-arena/shared';
import { InfrastructureStatus } from '../components/InfrastructureStatus.js';
import { getAgents, getLatestAgentSignals, getSystemStatus } from '../lib/api.js';

const numberLabel = (value: number | undefined): string =>
  typeof value === 'number' ? value.toLocaleString() : '—';

const actionClass: Record<AgentSignal['action'], string> = {
  bullish: 'text-emerald-300',
  bearish: 'text-rose-300',
  neutral: 'text-slate-200',
  abstain: 'text-amber-300',
};

export function DashboardPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [signals, setSignals] = useState<AgentSignal[]>([]);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const [nextAgents, nextSignals, nextStatus] = await Promise.all([
          getAgents(),
          getLatestAgentSignals(),
          getSystemStatus(),
        ]);
        if (!mounted) return;
        setAgents(nextAgents);
        setSignals(nextSignals);
        setStatus(nextStatus);
        setError(null);
      } catch (reason) {
        if (mounted) setError(reason instanceof Error ? reason.message : 'Dashboard data unavailable.');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 30_000);
    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const latestByAgent = useMemo(
    () => new Map(signals.map((signal) => [signal.agentId, signal])),
    [signals],
  );
  const market = status?.marketData;
  const stats = [
    { label: 'Tokens discovered', value: numberLabel(market?.tokensCount) },
    { label: 'Primary pools', value: numberLabel(market?.poolsCount) },
    { label: 'Observations', value: numberLabel(market?.observationsCount) },
    { label: 'Agent signals', value: numberLabel(signals.length) },
  ];

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">OVERVIEW / 00</p>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-description">
            Live Solana market discovery, deterministic agent signals, and runtime health.
          </p>
        </div>
        <span className="phase-label">PHASES 1–2 · DEPLOYED</span>
      </div>

      <section className="hero-panel mb-6">
        <div className="hero-grid">
          <div>
            <p className="eyebrow text-cyan-300">AGENT ARENA · LIVE RESEARCH</p>
            <h2 className="mt-3 max-w-xl text-2xl font-semibold leading-tight text-white sm:text-3xl">
              One market snapshot. Five independent strategies.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-400">
              Discover Solana tokens, preserve source-level market data, and compare transparent
              bullish, bearish, neutral, or abstain decisions from deterministic agents.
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

      {error && (
        <div className="panel mb-4 border border-amber-500/20 p-4 text-sm text-amber-200" role="status">
          Some live dashboard data could not be refreshed: {error}
        </div>
      )}

      <section className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Live platform metrics">
        {stats.map((item) => (
          <div className="panel p-4" key={item.label}>
            <p className="eyebrow">{item.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-100">
              {loading ? '…' : item.value}
            </p>
          </div>
        ))}
      </section>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="section-title">Infrastructure</h2>
        <span className="eyebrow">LIVE CHECK · 30S INTERVAL</span>
      </div>
      <InfrastructureStatus />

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title">Agent activity</h2>
          <span className="text-xs text-slate-500">
            {agents.length || 5} strategies · {signals.length} latest signals
          </span>
        </div>
        <div className="panel divide-y divide-white/[0.06]">
          {(agents.length ? agents : []).map((agent, index) => {
            const signal = latestByAgent.get(agent.id);
            return (
              <div className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5" key={agent.id}>
                <span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold tracking-wide text-slate-100">{agent.name}</p>
                  <p className="mt-1 truncate text-xs text-slate-500">{agent.description}</p>
                </div>
                {signal ? (
                  <div className="text-right">
                    <p className={`text-xs font-semibold uppercase ${actionClass[signal.action]}`}>{signal.action}</p>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      {signal.score.toFixed(1)} · {signal.confidence.toFixed(0)}% confidence
                    </p>
                  </div>
                ) : (
                  <span className="status-pill status-pending">
                    <span className="status-dot" />Awaiting first snapshot
                  </span>
                )}
              </div>
            );
          })}
          {!loading && agents.length === 0 && (
            <p className="px-5 py-5 text-sm text-slate-500">Agent catalogue is not available.</p>
          )}
          {loading && (
            <p className="px-5 py-5 text-sm text-slate-500">Loading live agent state…</p>
          )}
        </div>
      </section>

      <p className="mt-8 border-t border-white/[0.06] pt-4 text-xs leading-5 text-slate-600">
        Signals are research outputs, not executed trades or investment recommendations. Metrics
        are sourced from persisted provider observations; unavailable values remain blank.
        {market?.lastRunAt ? ` Last ingestion: ${new Date(market.lastRunAt).toLocaleString()}.` : ' Waiting for the first scheduled ingestion.'}
      </p>
    </div>
  );
}
