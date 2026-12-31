import { useEffect, useMemo, useState } from 'react';
import type { AgentAction, AgentId, AgentSignal } from '@agent-arena/shared';
import { getSimulationMarket, getSimulationSignals } from '../lib/api.js';
import type { SimulationMarket } from '../lib/api.js';

type Scenario = SimulationMarket['scenario'];
type Side = 'long' | 'short';
interface Position {
  id: string; mintAddress: string; symbol: string; agentId: AgentId; side: Side;
  quantity: number; entryPrice: number; capitalUsd: number; entryFeeUsd: number; openedAt: string;
}
interface ClosedTrade extends Position {
  exitPrice: number; closedAt: string; grossPnlUsd: number; exitFeeUsd: number; netPnlUsd: number;
}
interface Portfolio {
  version: 1; initialCapitalUsd: number; cashUsd: number;
  positions: Position[]; history: ClosedTrade[];
}

const STORAGE_KEY = 'agent-arena.paper-portfolio.v1';
const STARTING_CASH = 10_000;
const FEE_RATE = 0.001;
const scenarios: Scenario[] = ['sideways', 'bull', 'bear', 'volatile'];
const actionClass: Record<AgentAction, string> = {
  bullish: 'text-emerald-300', bearish: 'text-rose-300',
  neutral: 'text-amber-300', abstain: 'text-slate-500',
};
const money = (value: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(value) < 1 ? 6 : 2,
}).format(value);
const newPortfolio = (): Portfolio => ({
  version: 1, initialCapitalUsd: STARTING_CASH, cashUsd: STARTING_CASH, positions: [], history: [],
});
const loadPortfolio = (): Portfolio => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return newPortfolio();
    const data: unknown = JSON.parse(raw);
    if (typeof data === 'object' && data !== null &&
      'version' in data && data.version === 1 &&
      'cashUsd' in data && typeof data.cashUsd === 'number' &&
      'initialCapitalUsd' in data && typeof data.initialCapitalUsd === 'number' &&
      'positions' in data && Array.isArray(data.positions) &&
      'history' in data && Array.isArray(data.history)) return data as Portfolio;
  } catch { /* Start a clean local paper account when storage is empty or invalid. */ }
  return newPortfolio();
};
const grossPnl = (position: Position, price: number) =>
  (position.side === 'long' ? price - position.entryPrice : position.entryPrice - price) * position.quantity;

export function PaperTradingPage() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [market, setMarket] = useState<SimulationMarket | null>(null);
  const [signals, setSignals] = useState<AgentSignal[]>([]);
  const [scenario, setScenario] = useState<Scenario>('sideways');
  const [seed, setSeed] = useState(42);
  const [seedInput, setSeedInput] = useState('42');
  const [stakeUsd, setStakeUsd] = useState(500);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState(false);

  useEffect(() => { setPortfolio(loadPortfolio()); }, []);
  useEffect(() => {
    if (!portfolio) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolio));
      setStorageWarning(false);
    } catch { setStorageWarning(true); }
  }, [portfolio]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void Promise.all([getSimulationMarket(scenario, seed), getSimulationSignals(scenario, seed)])
      .then(([snapshot, result]) => {
        if (active) { setMarket(snapshot); setSignals(result.signals); }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Simulation data unavailable.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scenario, seed]);

  const prices = useMemo(
    () => new Map((market?.assets ?? []).map((asset) => [asset.mintAddress, asset.priceUsd] as const)),
    [market],
  );
  const marked = useMemo(() => (portfolio?.positions ?? []).map((position) => {
    const currentPrice = prices.get(position.mintAddress) ?? position.entryPrice;
    const gross = grossPnl(position, currentPrice);
    const exitFee = position.quantity * currentPrice * FEE_RATE;
    return { ...position, currentPrice, gross, exitFee, netPnl: gross - position.entryFeeUsd - exitFee };
  }), [portfolio, prices]);

  const cash = portfolio?.cashUsd ?? STARTING_CASH;
  const equity = cash + marked.reduce((sum, item) => sum + item.capitalUsd + item.gross - item.exitFee, 0);
  const realized = (portfolio?.history ?? []).reduce((sum, item) => sum + item.netPnlUsd, 0);
  const unrealized = marked.reduce((sum, item) => sum + item.netPnl, 0);
  const totalPnl = equity - (portfolio?.initialCapitalUsd ?? STARTING_CASH);
  const winRate = portfolio?.history.length
    ? portfolio.history.filter((trade) => trade.netPnlUsd > 0).length / portfolio.history.length * 100 : 0;

  const runScenario = () => {
    const parsed = Number(seedInput);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 2_147_483_647) {
      setSeed(parsed); setError(null);
    } else setError('Seed must be an integer between 0 and 2,147,483,647.');
  };

  const openPosition = (signal: AgentSignal) => {
    if (!portfolio || !market || loading) return;
    const side: Side | null = signal.action === 'bullish' ? 'long' : signal.action === 'bearish' ? 'short' : null;
    const price = prices.get(signal.mintAddress);
    if (!side || !price || stakeUsd < 25 || !Number.isFinite(stakeUsd)) return;
    const entryFeeUsd = stakeUsd * FEE_RATE;
    if (stakeUsd + entryFeeUsd > portfolio.cashUsd) {
      setError('Insufficient paper cash for this size plus entry fee.'); return;
    }
    const duplicate = portfolio.positions.some((item) =>
      item.mintAddress === signal.mintAddress && item.agentId === signal.agentId && item.side === side,
    );
    if (duplicate) { setError('This agent already has an open position for this asset and direction.'); return; }
    const position: Position = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      mintAddress: signal.mintAddress, symbol: signal.symbol ?? signal.mintAddress.slice(0, 8),
      agentId: signal.agentId, side, quantity: stakeUsd / price, entryPrice: price,
      capitalUsd: stakeUsd, entryFeeUsd, openedAt: new Date().toISOString(),
    };
    setPortfolio((current) => current ? {
      ...current, cashUsd: current.cashUsd - stakeUsd - entryFeeUsd,
      positions: [position, ...current.positions],
    } : current);
    setError(null);
  };

  const closePosition = (position: Position) => {
    if (!portfolio) return;
    const exitPrice = prices.get(position.mintAddress) ?? position.entryPrice;
    const gross = grossPnl(position, exitPrice);
    const exitFeeUsd = position.quantity * exitPrice * FEE_RATE;
    const trade: ClosedTrade = {
      ...position, exitPrice, closedAt: new Date().toISOString(), grossPnlUsd: gross,
      exitFeeUsd, netPnlUsd: gross - position.entryFeeUsd - exitFeeUsd,
    };
    setPortfolio((current) => current ? {
      ...current, cashUsd: current.cashUsd + position.capitalUsd + gross - exitFeeUsd,
      positions: current.positions.filter((item) => item.id !== position.id),
      history: [trade, ...current.history].slice(0, 100),
    } : current);
  };

  const reset = () => {
    if (window.confirm('Reset the paper account to $10,000 and delete its local history?')) {
      setPortfolio(newPortfolio()); setError(null);
    }
  };

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div><p className="eyebrow">EXECUTION LAB / 03</p><h1 className="page-title">Paper Trading</h1>
          <p className="page-description">Open simulated positions from agent signals and track portfolio performance.</p></div>
        <span className="phase-label">NO REAL ORDERS</span>
      </div>

      <section className="panel mb-4 flex flex-wrap items-end justify-between gap-4 p-4">
        <div><p className="eyebrow">MARKET SCENARIO</p><div className="mt-2 flex flex-wrap gap-2">
          {scenarios.map((value) => <button key={value} type="button" onClick={() => setScenario(value)}
            aria-pressed={scenario === value}
            className={scenario === value ? 'primary-button border-cyan-400 text-cyan-200' : 'primary-button'}>{value.toUpperCase()}</button>)}
        </div></div>
        <label className="text-xs text-slate-400">Seed
          <input type="number" min="0" max="2147483647" step="1" value={seedInput}
            onChange={(event) => setSeedInput(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') runScenario(); }}
            className="mt-1 block w-32 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200" />
        </label>
        <button type="button" className="primary-button" onClick={runScenario}>Load scenario</button>
      </section>

      <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-3 text-xs text-amber-200">
        PAPER ACCOUNT · Synthetic prices only. Simulated fee: 0.10% per side. Account and history persist in this browser.
      </div>
      {error && <div role="alert" className="panel mb-4 p-3 text-sm text-rose-300">{error}</div>}
      {storageWarning && <div role="status" className="panel mb-4 p-3 text-xs text-amber-300">Browser storage unavailable. Changes may not survive reload.</div>}

      <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4"><p className="eyebrow">PORTFOLIO EQUITY</p><p className="mt-2 text-2xl font-semibold tabular-nums text-white">{money(equity)}</p>
          <p className={`mt-1 text-xs ${totalPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{totalPnl >= 0 ? '+' : ''}{money(totalPnl)} total P&L</p></div>
        <div className="panel p-4"><p className="eyebrow">AVAILABLE CASH</p><p className="mt-2 text-2xl font-semibold tabular-nums text-white">{money(cash)}</p>
          <p className="mt-1 text-xs text-slate-500">Initial capital {money(portfolio?.initialCapitalUsd ?? STARTING_CASH)}</p></div>
        <div className="panel p-4"><p className="eyebrow">REALIZED / UNREALIZED</p><p className="mt-2 text-lg font-semibold tabular-nums text-white">{money(realized)} <span className="text-slate-600">/</span> {money(unrealized)}</p>
          <p className="mt-1 text-xs text-slate-500">Net of estimated fees</p></div>
        <div className="panel p-4"><p className="eyebrow">CLOSED / WIN RATE</p><p className="mt-2 text-2xl font-semibold tabular-nums text-white">{portfolio?.history.length ?? 0}<span className="text-sm text-slate-500"> / {winRate.toFixed(1)}%</span></p>
          <p className="mt-1 text-xs text-slate-500">{portfolio?.positions.length ?? 0} open positions</p></div>
      </section>

      <section className="panel mb-5 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="section-title">Signal execution</h2><p className="mt-1 text-xs text-slate-500">Bullish opens long · bearish opens short.</p></div>
          <label className="text-xs text-slate-400">Position size
            <input aria-label="Position size in USD" type="number" min="25" step="25" max={Math.floor(cash)}
              value={stakeUsd} onChange={(event) => setStakeUsd(Math.max(0, Number(event.target.value) || 0))}
              className="ml-2 w-28 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-200" />
          </label>
        </div>
        {loading ? <div className="flex items-center gap-3 py-8 text-sm text-slate-400"><span className="loading-ring" /> Loading agent signals…</div>
          : market ? <div className="grid gap-3 lg:grid-cols-3">
            {market.assets.map((asset) => <article key={asset.mintAddress} className="rounded-lg border border-slate-800 bg-slate-950/30 p-4">
              <div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-semibold text-white">{asset.name}</h3><p className="mt-1 text-xs text-slate-500">{asset.symbol}</p></div>
                <p className="font-mono text-sm text-slate-200">{money(asset.priceUsd)}</p></div>
              <div className="mt-4 space-y-2">
                {signals.filter((signal) => signal.mintAddress === asset.mintAddress).map((signal) => {
                  const side = signal.action === 'bullish' ? 'long' : signal.action === 'bearish' ? 'short' : null;
                  const exists = portfolio?.positions.some((position) => position.mintAddress === signal.mintAddress &&
                    position.agentId === signal.agentId && position.side === side) ?? false;
                  return <div key={signal.id} className="flex items-center justify-between gap-3 rounded-md border border-white/[0.05] bg-slate-900/60 p-3">
                    <div className="min-w-0"><p className="text-xs font-semibold text-slate-200">{signal.agentId}</p>
                      <p className={`mt-1 text-[10px] font-semibold ${actionClass[signal.action]}`}>{signal.action.toUpperCase()} · {signal.confidence.toFixed(0)}%</p></div>
                    <button type="button" disabled={!side || exists || stakeUsd < 25 || loading}
                      onClick={() => openPosition(signal)} className="primary-button shrink-0 disabled:cursor-not-allowed disabled:opacity-30">
                      {exists ? 'OPEN' : side ? `OPEN ${side.toUpperCase()}` : 'NO TRADE'}
                    </button>
                  </div>;
                })}
              </div>
            </article>)}
          </div> : <p className="py-6 text-sm text-slate-500">No market snapshot available.</p>}
      </section>

      <section className="panel mb-5 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="section-title">Open positions</h2>
          <p className="mt-1 text-xs text-slate-500">Marked against the selected synthetic scenario.</p></div><span className="status-pill status-pending">{marked.length} OPEN</span></div>
        {marked.length ? <div className="overflow-x-auto"><table className="w-full min-w-[740px] text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-3">Asset / agent</th><th className="px-3 py-3">Side</th><th className="px-3 py-3 text-right">Entry</th><th className="px-3 py-3 text-right">Mark</th><th className="px-3 py-3 text-right">Capital</th><th className="px-3 py-3 text-right">Net P&L</th><th /></tr></thead>
          <tbody className="divide-y divide-white/[0.06]">{marked.map((position) => <tr key={position.id}>
            <td className="px-3 py-3"><p className="font-semibold text-slate-200">{position.symbol}</p><p className="mt-1 text-[10px] text-slate-500">{position.agentId}</p></td>
            <td className={`px-3 py-3 font-semibold ${position.side === 'long' ? 'text-emerald-300' : 'text-rose-300'}`}>{position.side.toUpperCase()}</td>
            <td className="px-3 py-3 text-right font-mono text-slate-300">{money(position.entryPrice)}</td><td className="px-3 py-3 text-right font-mono text-slate-300">{money(position.currentPrice)}</td>
            <td className="px-3 py-3 text-right font-mono text-slate-300">{money(position.capitalUsd)}</td>
            <td className={`px-3 py-3 text-right font-mono font-semibold ${position.netPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{money(position.netPnl)}</td>
            <td className="px-3 py-3 text-right"><button type="button" className="primary-button" onClick={() => closePosition(position)}>Close</button></td>
          </tr>)}</tbody></table></div>
          : <div className="rounded-lg border border-dashed border-slate-800 p-7 text-center text-xs text-slate-500">No open positions. Open one from a directional agent signal above.</div>}
      </section>

      <section className="panel p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="section-title">Trade history</h2>
          <p className="mt-1 text-xs text-slate-500">Latest 100 closed simulated positions.</p></div>
          <div className="flex items-center gap-3"><span className="text-xs text-slate-500">{portfolio?.history.length ?? 0} CLOSED</span>
            <button type="button" onClick={reset} className="text-xs text-rose-300 hover:text-rose-200">Reset account</button></div></div>
        {portfolio?.history.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-3">Asset / agent</th><th className="px-3 py-3">Side</th><th className="px-3 py-3 text-right">Entry</th><th className="px-3 py-3 text-right">Exit</th><th className="px-3 py-3 text-right">Net P&L</th><th className="px-3 py-3 text-right">Closed</th></tr></thead>
          <tbody className="divide-y divide-white/[0.06]">{portfolio.history.map((trade) => <tr key={trade.id}>
            <td className="px-3 py-3"><p className="font-semibold text-slate-200">{trade.symbol}</p><p className="mt-1 text-[10px] text-slate-500">{trade.agentId}</p></td>
            <td className={`px-3 py-3 font-semibold ${trade.side === 'long' ? 'text-emerald-300' : 'text-rose-300'}`}>{trade.side.toUpperCase()}</td>
            <td className="px-3 py-3 text-right font-mono text-slate-300">{money(trade.entryPrice)}</td><td className="px-3 py-3 text-right font-mono text-slate-300">{money(trade.exitPrice)}</td>
            <td className={`px-3 py-3 text-right font-mono font-semibold ${trade.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{money(trade.netPnlUsd)}</td>
            <td className="px-3 py-3 text-right text-slate-500">{new Date(trade.closedAt).toLocaleString()}</td>
          </tr>)}</tbody></table></div> : <div className="py-6 text-center text-xs text-slate-500">Closed positions will appear here.</div>}
      </section>
      <p className="mt-4 text-[10px] text-slate-600">Scenario: {market?.scenario ?? scenario} · Seed: {market?.seed ?? seed} · Local browser storage · 0.10% fee per side.</p>
    </div>
  );
}
