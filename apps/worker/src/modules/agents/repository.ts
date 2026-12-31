import type { AgentSignal, AgentId } from '@agent-arena/shared';

interface SignalRow {
  id: string; snapshot_id: string; mint_address: string; symbol: string | null;
  agent_id: AgentId; strategy_version: string; action: AgentSignal['action'];
  score: number; confidence: number; reason_codes_json: string;
  quality_status: AgentSignal['qualityStatus']; created_at: string;
}
const mapRow = (row: SignalRow): AgentSignal => {
  let reasonCodes: string[] = [];
  try {
    const value: unknown = JSON.parse(row.reason_codes_json);
    if (Array.isArray(value)) reasonCodes = value.filter((item): item is string => typeof item === 'string');
  } catch { reasonCodes = ['REASON_CODES_UNAVAILABLE']; }
  return {
    id: row.id, snapshotId: row.snapshot_id, mintAddress: row.mint_address,
    symbol: row.symbol, agentId: row.agent_id, strategyVersion: row.strategy_version,
    action: row.action, score: row.score, confidence: row.confidence,
    reasonCodes, qualityStatus: row.quality_status, createdAt: row.created_at,
  };
};

export class AgentSignalRepository {
  constructor(private readonly db: D1Database) {}
  async save(signals: AgentSignal[]): Promise<void> {
    const statements = signals.map((s) => this.db.prepare(`
      INSERT INTO agent_signals (
        id, snapshot_id, mint_address, agent_id, strategy_version, action, score,
        confidence, reason_codes_json, quality_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(snapshot_id, agent_id, strategy_version) DO NOTHING
    `).bind(s.id, s.snapshotId, s.mintAddress, s.agentId, s.strategyVersion, s.action,
      s.score, s.confidence, JSON.stringify(s.reasonCodes), s.qualityStatus, s.createdAt));
    await this.db.batch(statements);
  }
  async latestByAgent(): Promise<AgentSignal[]> {
    const rows = await this.db.prepare(`
      WITH ranked AS (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY agent_id ORDER BY created_at DESC, id DESC) AS position
        FROM agent_signals
      )
      SELECT s.id, s.snapshot_id, s.mint_address, t.symbol, s.agent_id, s.strategy_version,
        s.action, s.score, s.confidence, s.reason_codes_json, s.quality_status, s.created_at
      FROM ranked r JOIN agent_signals s ON s.id = r.id
      LEFT JOIN tokens t ON t.mint_address = s.mint_address
      WHERE r.position = 1 ORDER BY s.agent_id ASC
    `).all<SignalRow>();
    return (rows.results ?? []).map(mapRow);
  }
  async forToken(mintAddress: string, limit: number): Promise<AgentSignal[]> {
    const rows = await this.db.prepare(`
      SELECT s.id, s.snapshot_id, s.mint_address, t.symbol, s.agent_id, s.strategy_version,
        s.action, s.score, s.confidence, s.reason_codes_json, s.quality_status, s.created_at
      FROM agent_signals s LEFT JOIN tokens t ON t.mint_address = s.mint_address
      WHERE s.mint_address = ? ORDER BY s.created_at DESC, s.agent_id ASC LIMIT ?
    `).bind(mintAddress, limit).all<SignalRow>();
    return (rows.results ?? []).map(mapRow);
  }
}
