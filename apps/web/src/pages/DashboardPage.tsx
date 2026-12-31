import { useEffect, useState } from 'react';
import { AGENT_CATALOG } from '@agent-arena/shared';
import { getSimulationMarket, getSimulationSignals } from '../lib/api.js';
import { InfrastructureStatus } from '../components/InfrastructureStatus.js';
export function DashboardPage() {
  const [market, setMarket] = useState<Awaited<ReturnType<typeof getSimulationMarket>> | null>(null);
  const [signals, setSignals] = useState<Awaited<ReturnType<typeof getSimulationSignals>>['signals']>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { let active = true; void Promise.all([getSimulationMarket('sideways'), getSimulationSignals('sideways')]).then(([m,s]) => { if (active) { setMarket(m); setSignals(s.signals); } }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Simulation unavailable.'); }); return () => { active = false; }; }, []);
  const bullish = signals.filter((signal) => signal.action === 'bullish').length;
  const bearish = signals.filter((signal) => signal.action === 'bearish').length;
  return <div className="page-enter">
    <div className="page-heading"><div><p className="eyebrow">OVERVIEW / 00</p><h1 className="page-title">Dashboard</h1><p className="page-description">Agent Arena simulation workspace. Market and agent activity is generated locally by the simulation engine.</p></div><span className="phase-label">SIMULATION MODE</span></div>
    <section className="hero-panel mb-6"><div className="hero-grid"><div><p className="eyebrow text-cyan-300">AGENT ARENA · PAPER ENVIRONMENT</p><h2 className="mt-3 max-w-xl text-2xl font-semibold leading-tight text-white sm:text-3xl">Five independent strategies. One shared market simulation.</h2><p className="mt-4 max-w-xl text-sm leading-6 text-slate-400">Explore synthetic market conditions, inspect agent signals and compare strategy behavior before connecting paid or rate-limited market data providers.</p></div><div className="hero-orbit" aria-hidden="true"><span className="orbit orbit-one" /><span className="orbit orbit-two" /><span className="orbit-core">AA</span><span className="orbit-node node-one" /><span className="orbit-node node-two" /><span className="orbit-node node-three" /></div></div></section>
    {error && <div className="panel mb-4 p-4 text-sm text-red-300" role="alert">{error}</div>}
    <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[{label:'Agents',value:AGENT_CATALOG.length},{label:'Synthetic assets',value:market?.assets.length ?? '—'},{label:'Signals generated',value:signals.length},{label:'Bullish / bearish',value:`${bullish} / ${bearish}`}].map((item) => <div className="panel p-4" key={item.label}><p className="eyebrow">{item.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-white">{item.value}</p></div>)}</div>
    <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-3 text-xs text-amber-200">SIMULATED ENVIRONMENT · No live market data, wallet connection or trade execution. Signals are not trading performance.</div>
    <div className="mb-3 flex items-center justify-between"><h2 className="section-title">Infrastructure</h2><span className="eyebrow">LIVE CHECK · 30S INTERVAL</span></div><InfrastructureStatus />
    <section className="mt-8"><div className="mb-3 flex items-center justify-between"><h2 className="section-title">Agent catalogue</h2><span className="text-xs text-slate-500">{AGENT_CATALOG.length} strategies registered</span></div><div className="panel divide-y divide-white/[0.06]">{AGENT_CATALOG.map((agent,index) => <div className="flex items-center gap-4 px-4 py-4 sm:px-5" key={agent.id}><span className="agent-index">{String(index+1).padStart(2,'0')}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold tracking-wide text-slate-100">{agent.name}</p><p className="mt-1 truncate text-xs text-slate-500">{agent.description}</p></div><span className="status-pill status-pending">SIMULATION</span></div>)}</div></section>
  </div>;
}
