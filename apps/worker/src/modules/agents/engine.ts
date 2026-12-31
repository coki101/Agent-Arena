import type { AgentAction, AgentId, AgentSignal } from '@agent-arena/shared';

export interface AgentSnapshotInput {
  snapshotId: string;
  mintAddress: string;
  capturedAt: string;
  token: { symbol: string | null };
  pool: { address: string; isPrimary: boolean } | null;
  market: {
    priceUsd: number | null;
    liquidityUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    volume: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
    transactions: {
      buysM5: number | null; sellsM5: number | null;
      buysH1: number | null; sellsH1: number | null;
      buysH24: number | null; sellsH24: number | null;
    };
    priceChanges: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  };
  sourceObservations: Array<{ provider: string; priceUsd: number | null }>;
  qualityStatus: AgentSignal['qualityStatus'];
  qualityFlags: string[];
}

interface Evaluation { action: AgentAction; score: number; confidence: number; reasonCodes: string[]; }
const VERSION = '1.0.0';
const clamp = (n: number, min = -100, max = 100): number => Math.max(min, Math.min(max, Number.isFinite(n) ? n : 0));
const finite = (n: number | null): number | null => n !== null && Number.isFinite(n) ? n : null;
const flow = (buys: number | null, sells: number | null): number => buys === null || sells === null ? 0 : clamp((buys - sells) / Math.max(1, buys + sells), -1, 1);
const norm = (n: number | null): number => n === null ? 0 : Math.tanh(n / 25) * 100;
const acceleration = (m5: number | null, h1: number | null): number => {
  if (m5 === null || h1 === null || h1 <= 0) return 0;
  const ratio = m5 / (h1 / 12);
  return clamp(((ratio - 1) / (ratio + 1)) * 100);
};
const actionFor = (score: number): AgentAction => score >= 12 ? 'bullish' : score <= -12 ? 'bearish' : 'neutral';

const blockedReasons = (input: AgentSnapshotInput): string[] => {
  const reasons: string[] = [];
  if (!input.pool?.isPrimary) reasons.push('PRIMARY_POOL_MISSING');
  if (finite(input.market.priceUsd) === null || (input.market.priceUsd ?? 0) <= 0) reasons.push('PRICE_UNAVAILABLE');
  if (input.qualityStatus === 'stale') reasons.push('SNAPSHOT_STALE');
  if (input.qualityStatus === 'conflicted') reasons.push('PRICE_CONFLICT');
  if (input.qualityStatus === 'invalid' || input.qualityStatus === 'unavailable') reasons.push('SNAPSHOT_NOT_USABLE');
  if (input.market.liquidityUsd === null || input.market.liquidityUsd < 100) reasons.push('LIQUIDITY_BELOW_MINIMUM');
  return reasons;
};
const finish = (score: number, reasons: string[], input: AgentSnapshotInput): Evaluation => {
  const bounded = Math.round(clamp(score) * 100) / 100;
  const confidence = clamp(32 + Math.abs(bounded) * 0.58 - (input.qualityStatus === 'partial' ? 14 : 0), 0, 95);
  return { action: actionFor(bounded), score: bounded, confidence: Math.round(confidence * 100) / 100, reasonCodes: [...new Set(reasons.length ? reasons : ['NO_STRONG_EDGE'])] };
};

const scout = (i: AgentSnapshotInput): Evaluation => {
  const m = i.market;
  const accel = acceleration(finite(m.volume.m5), finite(m.volume.h1));
  const buyFlow = flow(m.transactions.buysM5, m.transactions.sellsM5);
  const shortTrend = norm(finite(m.priceChanges.m5));
  const reasons: string[] = [];
  if (accel > 20) reasons.push('SHORT_VOLUME_ACCELERATING');
  if (buyFlow > 0.2) reasons.push('BUY_SIDE_ACTIVITY');
  if (shortTrend > 10) reasons.push('POSITIVE_SHORT_TERM_PRICE');
  if (accel < -20) reasons.push('SHORT_VOLUME_COOLING');
  if (buyFlow < -0.2) reasons.push('SELL_SIDE_ACTIVITY');
  return finish(accel * 0.5 + buyFlow * 35 + shortTrend * 0.15, reasons, i);
};
const oracle = (i: AgentSnapshotInput): Evaluation => {
  const p = i.market.priceChanges;
  const m5 = norm(finite(p.m5)), h1 = norm(finite(p.h1)), h6 = norm(finite(p.h6)), h24 = norm(finite(p.h24));
  let score = m5 * 0.1 + h1 * 0.2 + h6 * 0.3 + h24 * 0.4;
  const reasons: string[] = [];
  if (h24 > 25 && h6 > 10 && h1 > 0) reasons.push('MULTI_HORIZON_UPTREND');
  if (h24 < -25 && h6 < -10 && h1 < 0) reasons.push('MULTI_HORIZON_DOWNTREND');
  if (h24 > 30 && h1 < -10) { score -= 18; reasons.push('UPSIDE_MEAN_REVERSION_RISK'); }
  if (h24 < -30 && h1 > 10) { score += 18; reasons.push('DOWNSIDE_MEAN_REVERSION_RISK'); }
  if (Math.sign(h6) !== Math.sign(h24) && h6 !== 0 && h24 !== 0) reasons.push('TREND_HORIZON_DIVERGENCE');
  return finish(score, reasons, i);
};
const sentinel = (i: AgentSnapshotInput): Evaluation => {
  const m = i.market, liquidity = finite(m.liquidityUsd) ?? 0;
  let score = 72;
  const reasons = ['PRIMARY_POOL_SCREENED'];
  if (liquidity < 1_000) { score -= 28; reasons.push('THIN_LIQUIDITY'); }
  else if (liquidity < 5_000) { score -= 12; reasons.push('LIMITED_LIQUIDITY'); }
  const volume = finite(m.volume.h24);
  if (volume !== null && volume > 0 && liquidity > 0) {
    const turnover = volume / liquidity;
    if (turnover > 15) { score -= 20; reasons.push('EXTREME_LIQUIDITY_TURNOVER'); }
    else if (turnover > 6) { score -= 10; reasons.push('HIGH_LIQUIDITY_TURNOVER'); }
  }
  const fdv = finite(m.fdvUsd), cap = finite(m.marketCapUsd);
  if (fdv !== null && cap !== null && cap > 0) {
    const gap = fdv / cap;
    if (gap > 3) { score -= 18; reasons.push('HIGH_FDV_TO_MARKET_CAP'); }
    else if (gap > 1.8) { score -= 8; reasons.push('ELEVATED_FDV_TO_MARKET_CAP'); }
  }
  if (i.qualityStatus === 'partial') { score -= 15; reasons.push('PARTIAL_MARKET_DATA'); }
  if (i.qualityFlags.includes('PRICE_CONFLICT')) { score -= 25; reasons.push('PROVIDER_PRICE_CONFLICT'); }
  return finish(score - 50, reasons, i);
};
const momentum = (i: AgentSnapshotInput): Evaluation => {
  const m = i.market;
  const short = norm(finite(m.priceChanges.m5)), hourly = norm(finite(m.priceChanges.h1));
  const accel = acceleration(finite(m.volume.m5), finite(m.volume.h1));
  const buyFlow = flow(m.transactions.buysM5, m.transactions.sellsM5);
  const reasons: string[] = [];
  if (short > 12 && accel > 15) reasons.push('PRICE_AND_VOLUME_CONFIRMATION');
  if (short < -12 && accel > 15) reasons.push('DOWNSIDE_WITH_ACTIVE_VOLUME');
  if (buyFlow > 0.25) reasons.push('POSITIVE_TRANSACTION_IMBALANCE');
  if (short > 20 && hourly < 0) reasons.push('SHORT_TERM_REVERSAL_RISK');
  return finish(short * 0.4 + hourly * 0.2 + accel * 0.25 + buyFlow * 15, reasons, i);
};
const contrarian = (i: AgentSnapshotInput): Evaluation => {
  const p = i.market.priceChanges, m5 = finite(p.m5), h1 = finite(p.h1), h24 = finite(p.h24);
  const buyFlow = flow(i.market.transactions.buysM5, i.market.transactions.sellsM5);
  let score = 0;
  const reasons: string[] = [];
  if (h24 !== null && h24 > 50 && ((m5 !== null && m5 < 0) || (h1 !== null && h1 < 0))) { score -= 55; reasons.push('OVEREXTENDED_UPTREND_REVERSAL'); }
  if (h24 !== null && h24 < -35 && ((m5 !== null && m5 > 0) || (h1 !== null && h1 > 0))) { score += 45; reasons.push('DOWNTREND_REBOUND_ATTEMPT'); }
  if (buyFlow < -0.25) { score -= 20; reasons.push('SELL_PRESSURE_CONFIRMATION'); }
  if (buyFlow > 0.3 && h24 !== null && h24 < -15) { score += 18; reasons.push('BUYING_AGAINST_NEGATIVE_TREND'); }
  const prices = i.sourceObservations.map((x) => finite(x.priceUsd)).filter((x): x is number => x !== null && x > 0);
  if (prices.length >= 2) {
    const low = Math.min(...prices), high = Math.max(...prices);
    if (((high - low) / low) * 100 > 5) { score *= 0.65; reasons.push('PROVIDER_PRICE_DIVERGENCE'); }
  }
  return finish(score, reasons, i);
};

const strategies: Array<{ id: AgentId; run: (input: AgentSnapshotInput) => Evaluation }> = [
  { id: 'SCOUT', run: scout }, { id: 'ORACLE', run: oracle }, { id: 'SENTINEL', run: sentinel },
  { id: 'MOMENTUM', run: momentum }, { id: 'CONTRARIAN', run: contrarian },
];

export const runAgentStrategies = (input: AgentSnapshotInput): AgentSignal[] => {
  const blocked = blockedReasons(input);
  return strategies.map(({ id, run }) => {
    const result = blocked.length ? { action: 'abstain' as const, score: 0, confidence: 0, reasonCodes: blocked } : run(input);
    return {
      id: `${input.snapshotId}:${id}:${VERSION}`, snapshotId: input.snapshotId,
      mintAddress: input.mintAddress, symbol: input.token.symbol, agentId: id,
      strategyVersion: VERSION, action: result.action, score: result.score,
      confidence: result.confidence, reasonCodes: result.reasonCodes,
      qualityStatus: input.qualityStatus, createdAt: input.capturedAt,
    };
  });
};
