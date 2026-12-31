import { useEffect, useMemo, useState } from 'react';
import type { Agent, AgentAction } from '@agent-arena/shared';
import { getAgents, getSimulationSignals } from '../lib/api.js';

type Scenario = 'bull' | 'bear' | 'volatile' | 'sideways';
type ActionFilter = 'all' | AgentAction;

const scenarios: Scenario[] = ['sideways', 'bull', 'bear', 'volatile'];
const actionClass: Record<AgentAction, string> = {
  bullish: 'text-emerald-300',
  bearish: 'text-rose-300',
  neutral: 'text-amber-300',
  abstain: 'text-slate-400',
};

const average = (values: number[]): number =>
  values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [signals, setSignals] = useState<Awaited<ReturnType<typeof getSimulationSignals>>['signals']>([]);
  const [scenario, setScenario] = useState<Scenario>('sideways');
  const [seed, setSeed] = useState(42);
  const [seedInput, setSeedInput] = useState('42');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [minimumConfidence, setMinimumConfidence] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([getAgents(), getSimulationSignals(scenario, seed)])
      .then(([catalogue, result]) => {
        if (active) {
          setAgents(catalogue);
          setSignals(result.signals);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Agent simulation unavailable.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [scenario, seed]);

  const filteredSignals = useMemo(
    () => signals.filter((signal) =>
      (actionFilter === 'all' || signal.action === actionFilter) &&
      signal.confidence >= minimumConfidence,
    ),
    [signals, actionFilter, minimumConfidence],
  );

  const counts = useMemo(() => ({
    bullish: filteredSignals.filter((signal) => signal.action === 'bullish').length,
    bearish: filteredSignals.filter((signal) => signal.action === 'bearish').length,
    neutral: filteredSignals.filter((signal) => signal.action === 'neutral').length,
    abstain: filteredSignals.filter((signal) => signal.action === 'abstain').length,
  }), [filteredSignals]);

  const consensus = counts.bullish > counts.bearish
    ? 'Bullish bias'
    : counts.bearish > counts.bullish
      ? 'Bearish bias'
      : 'No directional consensus';

  const runWithSeed = () => {
    const parsed = Number(seedInput);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 2_147_483_647) {
      setSeed(parsed);
      setError(null);
    } else {
      setError('Seed must be an integer between 0 and 2,147,483,647.');
    }
  };

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE / 02</p>
          <h1 className="page-title">Agents</h1>
          <p className="page-description">Compare five deterministic strategies against the same reproducible market snapshot.</p>
        </div>
        <span className="phase-label">PAPER SIMULATION</span>
      </div>

      <section className="panel mb-4 space-y-4 p-4">
        <div>
          <p className="eyebrow">MARKET SCENARIO</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {scenarios.map((value) => (
              <button type="button" key={value} onClick={() => setScenario(value)}
                aria-pressed={scenario === value}
                className={scenario === value ? 'primary-button border-cyan-400 text-cyan-200' : 'primary-button'}>
                {value.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-400">
            Reproducible seed
            <input aria-label="Simulation seed" type="number" min="0" max="2147483647" step="1"
              value={seedInput} onChange={(event) => setSeedInput(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') runWithSeed(); }}
              className="mt-1 block w-36 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200" />
          </label>
          <button type="button" className="primary-button" onClick={runWithSeed}>Run simulation</button>
          <span className="pb-2 text-[10px] text-slate-500">Current run: {scenario} · seed {seed}</span>
        </div>
      </section>

      <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-3 text-xs text-amber-200">
        SIMULATED SIGNALS · Strategy tests only. These metrics do not represent historical returns or investment recommendations.
      </div>

      {error && <div className="panel mb-4 p-4 text-sm text-red-300" role="alert">{error}</div>}

      {loading ? (
        <div className="panel p-5 text-sm text-slate-400" aria-live="polite">Running agent strategies…</div>
      ) : (
        <>
          <section className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-4">
              <p className="eyebrow">SIGNALS MATCHING FILTERS</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{filteredSignals.length}<span className="ml-1 text-sm text-slate-500">/ {signals.length}</span></p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">MARKET BIAS</p>
              <p className="mt-2 text-lg font-semibold text-white">{consensus}</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">AVERAGE CONFIDENCE</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{average(filteredSignals.map((signal) => signal.confidence)).toFixed(1)}%</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">BULLISH / BEARISH</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{counts.bullish} <span className="text-slate-600">/</span> {counts.bearish}</p>
            </div>
          </section>

          <section className="panel mb-5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Signal filters</h2>
                <p className="mt-1 text-xs text-slate-500">Filters affect the summary and each strategy below.</p>
              </div>
              <button type="button" className="text-xs text-cyan-300 hover:text-cyan-200"
                onClick={() => { setActionFilter('all'); setMinimumConfidence(0); }}>
                Reset filters
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(['all', 'bullish', 'bearish', 'neutral', 'abstain'] as const).map((value) => (
                <button type="button" key={value} onClick={() => setActionFilter(value)}
                  aria-pressed={actionFilter === value}
                  className={actionFilter === value ? 'primary-button border-cyan-400 text-cyan-200' : 'primary-button'}>
                  {value === 'all' ? 'ALL ACTIONS' : value.toUpperCase()}
                </button>
              ))}
            </div>
            <label className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              Minimum confidence
              <input type="range" min="0" max="95" step="5" value={minimumConfidence}
                onChange={(event) => setMinimumConfidence(Number(event.target.value))}
                className="w-48 accent-cyan-400" />
              <span className="font-mono text-slate-200">{minimumConfidence}%</span>
            </label>
            <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
              <span className="text-emerald-300">Bullish {counts.bullish}</span>
              <span className="text-rose-300">Bearish {counts.bearish}</span>
              <span className="text-amber-300">Neutral {counts.neutral}</span>
              <span>Abstain {counts.abstain}</span>
            </div>
          </section>

          <div className="grid gap-3 lg:grid-cols-2">
            {agents.map((agent, index) => {
              const agentSignals = filteredSignals.filter((signal) => signal.agentId === agent.id);
              const bullish = agentSignals.filter((signal) => signal.action === 'bullish').length;
              const bearish = agentSignals.filter((signal) => signal.action === 'bearish').length;
              const confidence = average(agentSignals.map((signal) => signal.confidence));
              return (
                <article className="panel p-5" key={agent.id}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
                      <div>
                        <h2 className="font-semibold text-white">{agent.name}</h2>
                        <p className="text-[10px] text-slate-600">STRATEGY {agent.strategyVersion}</p>
                      </div>
                    </div>
                    <span className="status-pill status-pending">{agent.status}</span>
                  </div>
                  <p className="mt-3 text-sm text-slate-400">{agent.description}</p>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/[0.06] py-3 text-xs">
                    <div><p className="text-slate-500">Signals</p><p className="mt-1 font-semibold text-white">{agentSignals.length}</p></div>
                    <div><p className="text-slate-500">Bull / bear</p><p className="mt-1 font-semibold text-white">{bullish} / {bearish}</p></div>
                    <div><p className="text-slate-500">Avg. confidence</p><p className="mt-1 font-semibold text-white">{confidence.toFixed(1)}%</p></div>
                  </div>
                  <div className="mt-4 space-y-2">
                    {agentSignals.length ? agentSignals.map((signal) => (
                      <div key={signal.id} className="flex items-center justify-between gap-3 rounded-md bg-slate-950/40 p-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-200">{signal.symbol ?? signal.mintAddress.slice(0, 8)}</p>
                          <p className="mt-1 break-words text-[10px] text-slate-500">{signal.reasonCodes.join(' · ') || 'No reason codes'}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-semibold ${actionClass[signal.action]}`}>{signal.action.toUpperCase()}</p>
                          <p className="text-[10px] text-slate-500">{signal.confidence.toFixed(1)}% confidence</p>
                          <p className="text-[10px] text-slate-600">Score {signal.score.toFixed(1)}</p>
                        </div>
                      </div>
                    )) : <p className="rounded-md bg-slate-950/30 p-3 text-xs text-slate-500">No signals match the current filters.</p>}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
