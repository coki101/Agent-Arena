-- Phase 3: immutable directional predictions and horizon-based evaluation.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS predictions (
  id TEXT PRIMARY KEY NOT NULL,
  signal_id TEXT NOT NULL REFERENCES agent_signals(id) ON DELETE RESTRICT,
  snapshot_id TEXT NOT NULL REFERENCES market_snapshots(id) ON DELETE RESTRICT,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE RESTRICT,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN')),
  strategy_version TEXT NOT NULL,
  horizon_seconds INTEGER NOT NULL CHECK (horizon_seconds IN (300, 900, 3600, 14400)),
  direction TEXT NOT NULL CHECK (direction IN ('bullish', 'bearish')),
  reference_price TEXT NOT NULL,
  target_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (signal_id, horizon_seconds)
);
CREATE INDEX IF NOT EXISTS predictions_due_idx ON predictions(target_at, horizon_seconds);
CREATE INDEX IF NOT EXISTS predictions_agent_horizon_idx ON predictions(agent_id, horizon_seconds, created_at DESC);
CREATE INDEX IF NOT EXISTS predictions_mint_target_idx ON predictions(mint_address, target_at DESC);

CREATE TABLE IF NOT EXISTS prediction_evaluations (
  id TEXT PRIMARY KEY NOT NULL,
  prediction_id TEXT NOT NULL UNIQUE REFERENCES predictions(id) ON DELETE RESTRICT,
  observed_snapshot_id TEXT REFERENCES market_snapshots(id) ON DELETE RESTRICT,
  observed_at TEXT,
  observed_price TEXT,
  forward_return_pct REAL,
  outcome TEXT NOT NULL CHECK (outcome IN ('correct', 'incorrect', 'flat', 'unavailable')),
  data_quality TEXT NOT NULL CHECK (data_quality IN ('valid', 'partial', 'unavailable')),
  evaluated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS prediction_evaluations_outcome_idx ON prediction_evaluations(outcome, evaluated_at DESC);
