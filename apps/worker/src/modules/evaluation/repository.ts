import { classifyForwardReturn, createPredictions, type PredictionInsert } from './engine.js';
import type { AgentSignal } from '@agent-arena/shared';

interface DuePrediction {
  id: string;
  mint_address: string;
  direction: 'bullish' | 'bearish';
  reference_price: string;
  target_at: string;
  horizon_seconds: number;
}
interface SnapshotPrice {
  id: string;
  captured_at: string;
  market_json: string;
  quality_status: 'valid' | 'partial';
}
interface LeaderboardRow {
  agent_id: string;
  horizon_seconds: number;
  predictions: number;
  evaluated: number;
  correct: number;
  incorrect: number;
  flat: number;
  unavailable: number;
  average_directional_move_pct: number | null;
}

const toleranceSeconds = (horizon: number): number => Math.max(300, Math.floor(horizon * 0.25));

export class PredictionRepository {
  constructor(private readonly db: D1Database) {}

  async publish(signals: AgentSignal[], referencePrice: number | null, createdAt: string): Promise<number> {
    const predictions = createPredictions(signals, referencePrice, createdAt);
    if (!predictions.length) return 0;
    const statements = predictions.map((p: PredictionInsert) => this.db.prepare(`
      INSERT INTO predictions (
        id, signal_id, snapshot_id, mint_address, agent_id, strategy_version,
        horizon_seconds, direction, reference_price, target_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(signal_id, horizon_seconds) DO NOTHING
    `).bind(
      p.id, p.signalId, p.snapshotId, p.mintAddress, p.agentId, p.strategyVersion,
      p.horizonSeconds, p.direction, String(p.referencePrice), p.targetAt, p.createdAt,
    ));
    const results = await this.db.batch(statements);
    return results.reduce((total, result) => total + (result.meta?.changes ?? 0), 0);
  }

  async evaluateMatured(now = new Date()): Promise<{ evaluated: number; unavailable: number }> {
    const nowIso = now.toISOString();
    const due = await this.db.prepare(`
      SELECT p.id, p.mint_address, p.direction, p.reference_price, p.target_at, p.horizon_seconds
      FROM predictions p
      WHERE p.target_at <= ?
        AND NOT EXISTS (SELECT 1 FROM prediction_evaluations e WHERE e.prediction_id = p.id)
      ORDER BY p.target_at ASC
      LIMIT 100
    `).bind(nowIso).all<DuePrediction>();

    let evaluated = 0;
    let unavailable = 0;
    for (const prediction of due.results ?? []) {
      const tolerance = toleranceSeconds(prediction.horizon_seconds);
      const endAt = new Date(Date.parse(prediction.target_at) + tolerance * 1000).toISOString();
      const snapshot = await this.db.prepare(`
        SELECT id, captured_at, market_json, quality_status
        FROM market_snapshots
        WHERE mint_address = ? AND captured_at >= ? AND captured_at <= ?
          AND quality_status IN ('valid', 'partial')
        ORDER BY ABS(strftime('%s', captured_at) - strftime('%s', ?)) ASC
        LIMIT 1
      `).bind(prediction.mint_address, prediction.target_at, endAt, prediction.target_at)
        .first<SnapshotPrice>();

      let observedPrice: number | null = null;
      if (snapshot) {
        try {
          const market = JSON.parse(snapshot.market_json) as { market?: { priceUsd?: unknown } };
          const value = market.market?.priceUsd;
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) observedPrice = value;
        } catch { observedPrice = null; }
      }

      if (snapshot && observedPrice !== null) {
        const reference = Number(prediction.reference_price);
        const forwardReturn = (observedPrice / reference - 1) * 100;
        if (!Number.isFinite(reference) || reference <= 0 || !Number.isFinite(forwardReturn)) continue;
        const outcome = classifyForwardReturn(prediction.direction, forwardReturn);
        await this.db.prepare(`
          INSERT INTO prediction_evaluations (
            id, prediction_id, observed_snapshot_id, observed_at, observed_price,
            forward_return_pct, outcome, data_quality, evaluated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(prediction_id) DO NOTHING
        `).bind(
          crypto.randomUUID(), prediction.id, snapshot.id, snapshot.captured_at,
          String(observedPrice), forwardReturn, outcome, snapshot.quality_status, nowIso,
        ).run();
        evaluated += 1;
        continue;
      }

      if (Date.parse(nowIso) >= Date.parse(endAt)) {
        await this.db.prepare(`
          INSERT INTO prediction_evaluations (
            id, prediction_id, observed_snapshot_id, observed_at, observed_price,
            forward_return_pct, outcome, data_quality, evaluated_at
          ) VALUES (?, ?, NULL, NULL, NULL, NULL, 'unavailable', 'unavailable', ?)
          ON CONFLICT(prediction_id) DO NOTHING
        `).bind(crypto.randomUUID(), prediction.id, nowIso).run();
        unavailable += 1;
      }
    }
    return { evaluated, unavailable };
  }

  async forToken(mintAddress: string, limit = 50) {
    interface PredictionHistoryRow {
      id: string; agent_id: string; strategy_version: string; horizon_seconds: number;
      direction: 'bullish' | 'bearish'; reference_price: string; target_at: string; created_at: string;
      outcome: 'correct' | 'incorrect' | 'flat' | 'unavailable' | null;
      observed_at: string | null; observed_price: string | null; forward_return_pct: number | null;
      data_quality: 'valid' | 'partial' | 'unavailable' | null;
    }
    const rows = await this.db.prepare(`
      SELECT p.id, p.agent_id, p.strategy_version, p.horizon_seconds, p.direction,
        p.reference_price, p.target_at, p.created_at,
        e.outcome, e.observed_at, e.observed_price, e.forward_return_pct, e.data_quality
      FROM predictions p
      LEFT JOIN prediction_evaluations e ON e.prediction_id = p.id
      WHERE p.mint_address = ?
      ORDER BY p.created_at DESC, p.horizon_seconds ASC
      LIMIT ?
    `).bind(mintAddress, limit).all<PredictionHistoryRow>();
    return (rows.results ?? []).map((row) => ({
      id: row.id, agentId: row.agent_id, strategyVersion: row.strategy_version,
      horizonSeconds: row.horizon_seconds, direction: row.direction,
      referencePrice: Number(row.reference_price), targetAt: row.target_at, createdAt: row.created_at,
      outcome: row.outcome, observedAt: row.observed_at,
      observedPrice: row.observed_price === null ? null : Number(row.observed_price),
      forwardReturnPct: row.forward_return_pct,
      directionalMovePct: row.forward_return_pct === null ? null : row.direction === 'bearish' ? -row.forward_return_pct : row.forward_return_pct,
      dataQuality: row.data_quality,
    }));
  }

  async leaderboard(horizonSeconds?: number) {
    const rows = await this.db.prepare(`
      SELECT p.agent_id, p.horizon_seconds,
        COUNT(*) AS predictions,
        SUM(CASE WHEN e.outcome IN ('correct', 'incorrect', 'flat') THEN 1 ELSE 0 END) AS evaluated,
        SUM(CASE WHEN e.outcome = 'correct' THEN 1 ELSE 0 END) AS correct,
        SUM(CASE WHEN e.outcome = 'incorrect' THEN 1 ELSE 0 END) AS incorrect,
        SUM(CASE WHEN e.outcome = 'flat' THEN 1 ELSE 0 END) AS flat,
        SUM(CASE WHEN e.outcome = 'unavailable' THEN 1 ELSE 0 END) AS unavailable,
        AVG(CASE WHEN e.outcome IN ('correct', 'incorrect', 'flat') THEN CASE WHEN p.direction = 'bearish' THEN -e.forward_return_pct ELSE e.forward_return_pct END END) AS average_directional_move_pct
      FROM predictions p
      LEFT JOIN prediction_evaluations e ON e.prediction_id = p.id
      WHERE (? IS NULL OR p.horizon_seconds = ?)
      GROUP BY p.agent_id, p.horizon_seconds
      ORDER BY p.horizon_seconds ASC, p.agent_id ASC
    `).bind(horizonSeconds ?? null, horizonSeconds ?? null).all<LeaderboardRow>();

    return (rows.results ?? []).map((row) => {
      const decided = row.correct + row.incorrect;
      return {
        agentId: row.agent_id,
        horizonSeconds: row.horizon_seconds,
        predictions: row.predictions,
        evaluated: row.evaluated,
        correct: row.correct,
        incorrect: row.incorrect,
        flat: row.flat,
        unavailable: row.unavailable ?? 0,
        directionalAccuracy: decided > 0 ? row.correct / decided * 100 : null,
        averageDirectionalMovePct: row.average_directional_move_pct,
      };
    });
  }
}
