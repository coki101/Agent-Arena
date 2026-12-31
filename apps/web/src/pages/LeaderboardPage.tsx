import { useEffect, useState } from 'react';
import { getSimulationLeaderboard } from '../lib/api.js';
import type { SimulationLeaderboard } from '../lib/api.js';

type Scenario = 'sideways' | 'bull' | 'bear' | 'volatile';
const scenarios: Scenario[] = ['sideways', 'bull', 'bear', 'volatile'];
const horizons = [{ value: 2, label: '1 hour' }, { value: 4, label: '2 hours' }, { value: 8, label: '4 hours' }, { value: 12, label: '6 hours' }];
const moneyPct = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(3)}%`;

export function LeaderboardPage() {
  const [scenario, setScenario] = useState<Scenario>('sideways');
  const [seedInput, setSeedInput] = useState('42');
  const [seed, setSeed] = useState(42);
  const [horizon, setHorizon] = useState(4);
  const [data, setData] = useState<SimulationLeaderboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getSimulationLeaderboard(scenario, seed, horizon)
      .then((result) => { if (active) setData(result); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Leaderboard evaluation unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scenario, seed, horizon]);

  const applySeed = () => {
    const parsed = Number(seedInput);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 2_147_483_647) {
      setError('Seed must be an integer between 0 and 2,147,483,647.');
      return;
    }
    setSeed(parsed);
  };
  const top = data?.results[0];
  const totalSignals = data?.results.reduce((sum, item) => sum + item.evaluatedSignals, 0) ?? 0;

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div><p className="eyebrow">PERFORMANCE / 05</p><h1 className="page-title">Leaderboard</h1>
          <p className="page-description">Walk-forward scoring of each strategy against later synthetic price movement.</p></div>
        <span className="phase-label">SIMULATION ONLY</span>
      </div>
      <section className="panel mb-4 flex flex-wrap items-end justify-between gap-4 p-4">
        <div><p className="eyebrow">MARKET SCENARIO</p><div className="mt-2 flex flex-wrap gap-2">
          {scenarios.map((value) => <button key={value} type="button" onClick={() => setScenario(value)}
            aria-pressed={scenario === value} className={scenario === value ? 'primary-button border-cyan-400 text-cyan-200' : 'primary-button'}>{value.toUpperCase()}</button>)}
        </div></div>
        <label className="text-xs text-slate-400">Evaluation horizon
          <select value={horizon} onChange={(event) => setHorizon(Number(event.target.value))}
            className="mt-1 block rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200">
            {horizons.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">Seed
          <input type="number" min="0" max="2147483647" step="1" value={seedInput}
            onChange={(event) => setSeedInput(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') applySeed(); }}
            className="mt-1 block w-32 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200" />
        </label>
        <button type="button" className="primary-button" onClick={applySeed}>Evaluate</button>
      </section>
      <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-3 text-xs leading-5 text-amber-200">
        {data?.disclaimer ?? 'Synthetic walk-forward evaluation. No live market prices or real trades are used.'}
      </div>
      {error && <div role="alert" className="panel mb-4 p-3 text-sm text-rose-300">{error}</div>}
      {loading ? <div className="panel flex items-center gap-3 p-6 text-sm text-slate-400"><span className="loading-ring" /> Evaluating strategy history…</div>
        : data ? <>
          <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="panel p-4"><p className="eyebrow">TOP RANKED</p><p className="mt-2 text-xl font-semibold text-white">{top?.agentId ?? '—'}</p>
              <p className="mt-1 text-xs text-slate-500">{top ? `Score ${top.rankScorePct.toFixed(1)} / 100` : 'No directional predictions'}</p></div>
            <div className="panel p-4"><p className="eyebrow">EVALUATED SIGNALS</p><p className="mt-2 text-2xl font-semibold tabular-nums text-white">{totalSignals}</p>
              <p className="mt-1 text-xs text-slate-500">{data.evaluatedAssets} synthetic assets</p></div>
            <div className="panel p-4"><p className="eyebrow">EVALUATION HORIZON</p><p className="mt-2 text-2xl font-semibold text-white">{data.horizonMinutes / 60}h</p>
              <p className="mt-1 text-xs text-slate-500">Future close vs. signal close</p></div>
            <div className="panel p-4"><p className="eyebrow">ROUND-TRIP FEE MODEL</p><p className="mt-2 text-2xl font-semibold text-white">{data.simulatedRoundTripFeesPct.toFixed(2)}%</p>
              <p className="mt-1 text-xs text-slate-500">Deducted from directional move</p></div>
          </section>
          <section className="panel mb-5 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="section-title">Agent rankings</h2><p className="mt-1 text-xs text-slate-500">Composite rank = 70% directional accuracy + 30% positive moves after simulated fees.</p></div>
              <span className="status-pill status-pending">{scenario.toUpperCase()} · SEED {seed}</span>
            </div>
            <div className="overflow-x-auto"><table className="w-full min-w-[790px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr>
                <th className="px-3 py-3">Rank / agent</th><th className="px-3 py-3 text-right">Score</th>
                <th className="px-3 py-3 text-right">Accuracy</th><th className="px-3 py-3 text-right">Positive after fees</th>
                <th className="px-3 py-3 text-right">Avg. net edge</th><th className="px-3 py-3 text-right">Signals</th>
              </tr></thead>
              <tbody className="divide-y divide-white/[0.06]">{data.results.map((row, index) => <tr key={row.agentId}>
                <td className="px-3 py-4"><div className="flex items-center gap-3"><span className="agent-index">{String(index + 1).padStart(2, '0')}</span>
                  <div><p className="font-semibold text-slate-200">{row.agentId}</p><p className="mt-1 text-[10px] text-slate-500">{row.evaluatedSignals} evaluated</p></div></div></td>
                <td className="px-3 py-4 text-right font-mono font-semibold text-cyan-200">{row.rankScorePct.toFixed(1)}</td>
                <td className="px-3 py-4 text-right font-mono text-slate-300">{row.accuracyPct.toFixed(1)}%</td>
                <td className="px-3 py-4 text-right font-mono text-slate-300">{row.positiveAfterFeesPct.toFixed(1)}%</td>
                <td className={`px-3 py-4 text-right font-mono ${row.averageNetEdgePct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{moneyPct(row.averageNetEdgePct)}</td>
                <td className="px-3 py-4 text-right font-mono text-slate-400">{row.evaluatedSignals}</td>
              </tr>)}</tbody>
            </table></div>
          </section>
          <section className="panel p-4"><h2 className="section-title">Directional accuracy by agent</h2>
            <div className="mt-4 space-y-4">{data.results.map((row) => <div key={row.agentId}>
              <div className="mb-1 flex items-center justify-between text-xs"><span className="font-semibold text-slate-300">{row.agentId}</span><span className="font-mono text-slate-400">{row.accuracyPct.toFixed(1)}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${Math.max(0, Math.min(100, row.accuracyPct))}%` }} /></div>
            </div>)}</div>
          </section>
          <p className="mt-4 text-[10px] text-slate-600">{data.evaluationWindow} · Mean confidence is diagnostic only, not a calibrated probability. {data.disclaimer}</p>
        </> : <div className="empty-panel">No leaderboard data available.</div>}
    </div>
  );
}
