import { useEffect, useState } from 'react';
import { getAgentLeaderboard } from '../lib/api.js';
import type { AgentLeaderboardEntry } from '../lib/api.js';

const horizons = [
  { value: 'all', label: 'All horizons' },
  { value: '300', label: '5 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '3600', label: '1 hour' },
  { value: '14400', label: '4 hours' },
] as const;

const agentNames: Record<string, string> = {
  SCOUT: 'Scout',
  ORACLE: 'Oracle',
  SENTINEL: 'Sentinel',
  MOMENTUM: 'Momentum',
  CONTRARIAN: 'Contrarian',
};

const horizonLabel = (seconds: number): string =>
  horizons.find((item) => item.value === String(seconds))?.label ?? `${seconds}s`;

const percent = (value: number | null): string =>
  value === null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

export function LeaderboardPage() {
  const [horizon, setHorizon] = useState('all');
  const [entries, setEntries] = useState<AgentLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    const selected = horizon === 'all' ? undefined : Number(horizon);
    void getAgentLeaderboard(selected)
      .then((result) => { if (mounted) setEntries(result); })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? reason.message : 'Unable to load agent performance.');
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [horizon]);

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PERFORMANCE / 04</p>
          <h1 className="page-title">Leaderboard</h1>
          <p className="page-description">Measured outcomes from immutable agent predictions. No simulated scores.</p>
        </div>
        <label className="flex flex-col gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Evaluation horizon
          <select
            value={horizon}
            onChange={(event) => setHorizon(event.target.value)}
            className="min-w-36 rounded-md border border-white/10 bg-slate-900 px-3 py-2 text-xs normal-case tracking-normal text-slate-200 outline-none focus:border-cyan-400/40"
          >
            {horizons.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="panel mb-4 p-4 text-sm text-red-300" role="alert">Performance data unavailable: {error}</div>}
      {loading && <div className="panel flex items-center gap-3 p-5 text-sm text-slate-400"><span className="loading-ring" />Loading evaluated predictions…</div>}

      {!loading && !error && entries.length === 0 && (
        <div className="empty-panel">
          <div className="empty-glyph">∑</div>
          <p className="eyebrow">NO EVALUATIONS PUBLISHED</p>
          <h2 className="mt-3 text-lg font-semibold text-slate-200">Scoring starts with real market snapshots</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
            Directional predictions are created only when an agent produces a usable bullish or bearish signal.
            Results appear after the selected horizon has passed and a future market observation is available.
          </p>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.07] text-[10px] uppercase tracking-wider text-slate-500">
                <th className="px-5 py-4 font-semibold">Agent</th>
                <th className="px-4 py-4 font-semibold">Horizon</th>
                <th className="px-4 py-4 text-right font-semibold">Accuracy</th>
                <th className="px-4 py-4 text-right font-semibold">Avg. directional move</th>
                <th className="px-4 py-4 text-right font-semibold">Correct / wrong</th>
                <th className="px-5 py-4 text-right font-semibold">Sample</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={`${entry.agentId}-${entry.horizonSeconds}`} className="border-b border-white/[0.045] last:border-0">
                  <td className="px-5 py-4 text-sm font-semibold text-slate-200">{agentNames[entry.agentId] ?? entry.agentId}</td>
                  <td className="px-4 py-4 text-xs text-slate-400">{horizonLabel(entry.horizonSeconds)}</td>
                  <td className="px-4 py-4 text-right font-mono text-sm text-cyan-200">
                    {entry.directionalAccuracy === null ? '—' : `${entry.directionalAccuracy.toFixed(1)}%`}
                  </td>
                  <td className={`px-4 py-4 text-right font-mono text-sm ${(entry.averageDirectionalMovePct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {percent(entry.averageDirectionalMovePct)}
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs text-slate-300">{entry.correct} / {entry.incorrect}</td>
                  <td className="px-5 py-4 text-right text-xs text-slate-400">
                    {entry.evaluated} evaluated
                    {entry.unavailable > 0 && <span className="ml-1 text-slate-600">· {entry.unavailable} unavailable</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-white/[0.06] px-5 py-3 text-[10px] leading-5 text-slate-600">
            Directional accuracy = correct / (correct + incorrect). Flat and unavailable outcomes are excluded from the accuracy denominator.
          </div>
        </div>
      )}
    </div>
  );
}
