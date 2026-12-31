import type { AgentSignal } from '@agent-arena/shared';

export const PREDICTION_HORIZONS = [300, 900, 3600, 14400] as const;
export type PredictionHorizon = (typeof PREDICTION_HORIZONS)[number];

export interface PredictionInsert {
  id: string;
  signalId: string;
  snapshotId: string;
  mintAddress: string;
  agentId: AgentSignal['agentId'];
  strategyVersion: string;
  horizonSeconds: PredictionHorizon;
  direction: 'bullish' | 'bearish';
  referencePrice: number;
  targetAt: string;
  createdAt: string;
}

export const createPredictions = (
  signals: AgentSignal[],
  referencePrice: number | null,
  createdAt: string,
): PredictionInsert[] => {
  if (referencePrice === null || !Number.isFinite(referencePrice) || referencePrice <= 0) return [];
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) return [];
  const predictions: PredictionInsert[] = [];
  for (const signal of signals) {
    if (signal.action !== 'bullish' && signal.action !== 'bearish') continue;
    if (signal.qualityStatus !== 'valid' && signal.qualityStatus !== 'partial') continue;
    for (const horizonSeconds of PREDICTION_HORIZONS) {
      predictions.push({
        id: `${signal.id}:${horizonSeconds}`,
        signalId: signal.id,
        snapshotId: signal.snapshotId,
        mintAddress: signal.mintAddress,
        agentId: signal.agentId,
        strategyVersion: signal.strategyVersion,
        horizonSeconds,
        direction: signal.action,
        referencePrice,
        targetAt: new Date(createdMs + horizonSeconds * 1000).toISOString(),
        createdAt,
      });
    }
  }
  return predictions;
};

export const classifyForwardReturn = (
  direction: 'bullish' | 'bearish',
  forwardReturnPct: number,
  flatThresholdPct = 0.25,
): 'correct' | 'incorrect' | 'flat' => {
  if (!Number.isFinite(forwardReturnPct) || Math.abs(forwardReturnPct) <= flatThresholdPct) return 'flat';
  return direction === 'bullish'
    ? forwardReturnPct > 0 ? 'correct' : 'incorrect'
    : forwardReturnPct < 0 ? 'correct' : 'incorrect';
};
