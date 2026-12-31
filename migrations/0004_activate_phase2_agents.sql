-- Align the persistent agent catalogue with the Phase 2 deterministic strategy modules.
UPDATE agents
SET
  description = CASE id
    WHEN 'SCOUT' THEN 'Detects acceleration in short-window volume and buy-side activity.'
    WHEN 'ORACLE' THEN 'Balances multi-horizon trend strength with mean-reversion risk.'
    WHEN 'SENTINEL' THEN 'Scores liquidity depth, valuation stretch and market-data integrity.'
    WHEN 'MOMENTUM' THEN 'Measures short-term price, volume and transaction-flow acceleration.'
    WHEN 'CONTRARIAN' THEN 'Looks for exhaustion, short/long trend divergence and provider disagreement.'
    ELSE description
  END,
  status = CASE WHEN status = 'pending' THEN 'active' ELSE status END,
  strategy_version = CASE WHEN strategy_version = '0.0.0' THEN '1.0.0' ELSE strategy_version END,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id IN ('SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN');
