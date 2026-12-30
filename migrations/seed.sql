-- Idempotent seed. Existing agent status and strategy versions are preserved.
INSERT INTO agents (id, name, description, status, strategy_version)
VALUES
  ('SCOUT', 'SCOUT', 'Candidate discovery and early activity acceleration.', 'pending', '0.0.0'),
  ('ORACLE', 'ORACLE', 'Statistical trend, volatility, and mean-reversion analysis.', 'pending', '0.0.0'),
  ('SENTINEL', 'SENTINEL', 'Liquidity, concentration, and data-quality risk checks.', 'pending', '0.0.0'),
  ('MOMENTUM', 'MOMENTUM', 'Price, volume, and transaction acceleration analysis.', 'pending', '0.0.0'),
  ('CONTRARIAN', 'CONTRARIAN', 'Contradiction checks and missing-evidence review.', 'pending', '0.0.0')
ON CONFLICT(id) DO NOTHING;
