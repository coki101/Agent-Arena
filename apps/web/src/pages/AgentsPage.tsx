import { useEffect, useMemo, useState } from 'react';
import type { Agent, AgentSignal } from '@agent-arena/shared';
import { getAgents, getLatestAgentSignals } from '../lib/api.js';

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [signals, setSignals] = useState<AgentSignal[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    void Promise.all([getAgents(), getLatestAgentSignals()])
      .then(([catalogue, latest]) => {
        if (!mounted) return;
        setAgents(catalogue);
        setSignals(latest);
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : 'Unable to load agent state.');
      });
    return () => { mounted = false; };
  }, []);
  const latestByAgent = useMemo(() => new Map(signals.map((signal) => [signal.agentId, signal])), [signals]);
  const timeLabel = (value: string): string => new Date(value).toLocaleString();

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / 02</p>
          <h1 className="page-title">Agents</h1>
          <p className="page-description">Five deterministic strategies evaluating the same frozen market snapshots.</p>
        </div>
        <span className="phase-label">STRATEGIES ACTIVE</span>
      </div>
      {error && <div className="panel mb-4 p-4 text-sm text-red-300" role="alert">Agent data unavailable: {error}</div>}
      {!agents && !error && <div className="panel p-5 text-sm text-slate-400">Loading agent strategies…</div>}
      {agents && (
        <div className="grid gap-3 lg:grid-cols-2">
          {agents.map((agent, index) => {
            const signal = latestByAgent.get(agent.id);
            return (
              <article className="panel p-5" key={agent.id}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
                    <div><h2 className="text-base font-semibold tracking-wide text-white">{agent.name}</h2><p className="mt-1 text-[11px] text-slate-600">STRATEGY {agent.strategyVersion}</p></div>
                  </div>
                  <span className="rounded border border-emerald-500/20 px-2 py-1 text-[10px] uppercase tracking-wider text-emerald-300">{agent.status}</span>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-400">{agent.description}</p>
                <div className="mt-5 border-t border-white/[0.06] pt-4">
                  {signal ? (
                    <>
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <p className="eyebrow">LATEST SIGNAL · {signal.symbol ?? signal.mintAddress.slice(0, 6)}</p>
                          <p className={`mt-1 text-lg font-semibold uppercase ${signal.action === 'bullish' ? 'text-emerald-300' : signal.action === 'bearish' ? 'text-rose-300' : signal.action === 'abstain' ? 'text-amber-300' : 'text-slate-200'}`}>{signal.action}</p>
                        </div>
                        <div className="text-right"><p className="font-mono text-sm text-slate-200">Score {signal.score.toFixed(1)}</p><p className="mt-1 text-xs text-slate-500">Confidence {signal.confidence.toFixed(1)}%</p></div>
                      </div>
                      <p className="mt-3 text-xs leading-5 text-slate-500">{signal.reasonCodes.join(' · ')}</p>
                      <p className="mt-2 text-[10px] text-slate-600">{timeLabel(signal.createdAt)} · snapshot {signal.snapshotId.slice(0, 12)}</p>
                    </>
                  ) : <p className="text-xs text-slate-500">Waiting for the first eligible market snapshot.</p>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
