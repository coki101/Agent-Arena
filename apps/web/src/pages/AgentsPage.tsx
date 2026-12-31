import { useEffect, useState } from 'react';
import type { Agent } from '@agent-arena/shared';
import { getAgents } from '../lib/api.js';
import { StatusPill } from '../components/StatusPill.js';

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void getAgents()
      .then((data) => {
        if (mounted) setAgents(data);
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : 'Unable to load agents.');
      });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / 02</p>
          <h1 className="page-title">Agents</h1>
          <p className="page-description">The five defined strategies and their current implementation state.</p>
        </div>
        <span className="phase-label">CATALOGUE ONLY</span>
      </div>
      {error && <div className="panel mb-4 p-4 text-sm text-red-300" role="alert">Agent catalogue unavailable: {error}</div>}
      {!agents && !error && <div className="panel p-5 text-sm text-slate-400">Loading agent catalogue…</div>}
      {agents && (
        <div className="grid gap-3 lg:grid-cols-2">
          {agents.map((agent, index) => (
            <article className="panel p-5" key={agent.id}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h2 className="text-base font-semibold tracking-wide text-white">{agent.name}</h2>
                    <p className="mt-1 text-[11px] text-slate-600">STRATEGY {agent.strategyVersion}</p>
                  </div>
                </div>
                <StatusPill status={agent.status} />
              </div>
              <p className="mt-5 text-sm leading-6 text-slate-400">{agent.description}</p>
              <div className="mt-5 border-t border-white/[0.06] pt-3 text-xs text-slate-600">
                Strategy implementation is scheduled for Phase 2.
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
