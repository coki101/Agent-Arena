-- Idempotent seed. Existing runtime status is preserved; descriptions and strategy versions stay current.
INSERT INTO agents (id, name, description, status, strategy_version)
VALUES
  ('SCOUT', 'SCOUT', 'Detects acceleration in short-window volume and buy-side activity.', 'active', '1.0.0'),
  ('ORACLE', 'ORACLE', 'Balances multi-horizon trend strength with mean-reversion risk.', 'active', '1.0.0'),
  ('SENTINEL', 'SENTINEL', 'Scores liquidity depth, valuation stretch and market-data integrity.', 'active', '1.0.0'),
  ('MOMENTUM', 'MOMENTUM', 'Measures short-term price, volume and transaction-flow acceleration.', 'active', '1.0.0'),
  ('CONTRARIAN', 'CONTRARIAN', 'Looks for exhaustion, short/long trend divergence and provider disagreement.', 'active', '1.0.0')
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  description = excluded.description,
  strategy_version = excluded.strategy_version,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
