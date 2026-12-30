-- Agent Arena Phase 0: minimal operational schema.
-- Timestamps are UTC ISO-8601 strings.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS system_metadata (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'disabled')),
  strategy_version TEXT NOT NULL DEFAULT '0.0.0',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS agents_status_idx ON agents(status);

CREATE TABLE IF NOT EXISTS system_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
  message TEXT NOT NULL,
  metadata TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS system_events_created_at_idx ON system_events(created_at);
CREATE INDEX IF NOT EXISTS system_events_type_idx ON system_events(event_type);
CREATE UNIQUE INDEX IF NOT EXISTS system_events_type_time_unique
  ON system_events(event_type, created_at);

INSERT INTO agents (id, name, description, status, strategy_version)
VALUES
  ('SCOUT', 'SCOUT', 'Candidate discovery and early activity acceleration.', 'pending', '0.0.0'),
  ('ORACLE', 'ORACLE', 'Statistical trend, volatility, and mean-reversion analysis.', 'pending', '0.0.0'),
  ('SENTINEL', 'SENTINEL', 'Liquidity, concentration, and data-quality risk checks.', 'pending', '0.0.0'),
  ('MOMENTUM', 'MOMENTUM', 'Price, volume, and transaction acceleration analysis.', 'pending', '0.0.0'),
  ('CONTRARIAN', 'CONTRARIAN', 'Contradiction checks and missing-evidence review.', 'pending', '0.0.0')
ON CONFLICT(id) DO NOTHING;
