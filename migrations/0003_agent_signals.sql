-- Phase 2: immutable deterministic agent decisions per frozen market snapshot.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS agent_signals (
  id TEXT PRIMARY KEY NOT NULL,
  snapshot_id TEXT NOT NULL REFERENCES market_snapshots(id) ON DELETE CASCADE,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN')),
  strategy_version TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('bullish', 'bearish', 'neutral', 'abstain')),
  score REAL NOT NULL CHECK (score >= -100 AND score <= 100),
  confidence REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 100),
  reason_codes_json TEXT NOT NULL DEFAULT '[]',
  quality_status TEXT NOT NULL CHECK (quality_status IN ('valid', 'partial', 'stale', 'conflicted', 'invalid', 'unavailable')),
  created_at TEXT NOT NULL,
  UNIQUE (snapshot_id, agent_id, strategy_version)
);
CREATE INDEX IF NOT EXISTS agent_signals_mint_created_idx ON agent_signals(mint_address, created_at DESC);
CREATE INDEX IF NOT EXISTS agent_signals_agent_created_idx ON agent_signals(agent_id, created_at DESC);
