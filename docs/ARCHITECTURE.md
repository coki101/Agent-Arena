# Architecture

## 1. Runtime topology

The MVP uses two deployables and one database:

- **Cloudflare Pages:** static React/Vite dashboard. Static asset requests do not consume Workers request quota.
- **Cloudflare Worker:** Hono API, scheduled ingestion/evaluation, D1 access, and selective Workers AI inference.
- **Cloudflare D1:** relational source of truth for token metadata, market snapshots, predictions, evaluations, and leaderboard aggregates.

Do not deploy a permanently running Node process. Do not use Render Free for scheduled or persistent jobs.

## 2. Why this is the fastest free-tier path

- One Cloudflare account covers static hosting, API runtime, scheduled invocations, SQL storage, and model inference.
- D1 removes a separate database account and network connection from the first release.
- The Worker `scheduled()` handler is enough for the first polling loop. Add Queues only when jobs need buffering or independent retries.
- Use Workers AI through its native binding. Add AI Gateway once request-level analytics or model routing is useful; it is available on free accounts but is not a prerequisite for the first inference call.
- Use native TypeScript modules for the agents instead of adding Mastra/LangGraph initially. This avoids framework/runtime compatibility work and keeps the decision logic deterministic and testable.

## 3. Free-tier operating constraints

Verify quotas in the provider dashboards before launch; they can change.

### Cloudflare Workers / Pages

- Workers Free: 100,000 dynamic requests per day.
- Workers Free CPU: 10 ms per invocation. Network waits are not CPU time, but heavy computation must be split into small jobs.
- Pages static asset requests are free and unlimited. Pages Functions, if used, count against Workers quotas.
- Keep the dashboard static; route API requests to the Worker.

### Workers AI

- Free allocation: 10,000 Neurons per day.
- Choose a model that the current model catalog marks as available on Workers Free.
- Do not call an LLM on every price tick or for every token.
- Use inference only for selected research/explanation tasks. If the quota is exhausted, the quantitative pipeline must continue without LLM features.

### D1

- Workers Free allowance: 5 million rows read/day, 100,000 rows written/day, 5 GB storage total, up to 10 databases.
- Batch writes, use indexes, query narrow ranges, and aggregate old snapshots.
- Never store every raw RPC response. Persist normalized fields needed for scoring.

### Queues

- Free allowance: 10,000 operations/day; free-tier message retention is 24 hours.
- Queues are optional for the first polling slice. Introduce them for burst smoothing, retries, or separation of ingestion from agent evaluation.

### R2

- Free allowance: 10 GB-month Standard storage, 1 million Class A operations/month, 10 million Class B operations/month, free egress.
- Defer R2 until there is a concrete need for large immutable datasets or exported artifacts.

## 4. Data providers

### DEX Screener

Use the public API for candidate discovery and pair snapshots. Respect documented endpoint-specific limits:
- Latest token profiles: 60 requests/minute.
- Pair and token-pair endpoints: 300 requests/minute.

Do not treat promoted/profiled tokens as the entire universe. Clearly label discovery coverage and keep provider access behind an adapter.

### Helius Free

Use for targeted on-chain lookups on shortlisted tokens, not for unbounded scans. Current published Free plan: 1 million credits/month and 10 RPC requests/second. Add request budgets, caching, and backoff.

### Birdeye Standard Free (optional)

Published Standard Free allowance: 30,000 compute units/month and 1 request/second, with endpoint access restrictions. Add only after confirming the required endpoint is available on the account. Do not make the core app dependent on it.

## 5. Agent contract

Each agent is an independently testable TypeScript function:

```ts
type AgentId =
  | "SCOUT"
  | "ORACLE"
  | "SENTINEL"
  | "MOMENTUM"
  | "CONTRARIAN";

type Direction = "bullish" | "bearish" | "neutral";

interface AgentInput {
  token: NormalizedToken;
  market: MarketSnapshot;
  onChain?: OnChainSnapshot;
  features: FeatureVector;
  horizon: "5m" | "15m" | "1h" | "4h";
}

interface AgentSignal {
  agentId: AgentId;
  direction: Direction;
  confidence: number; // normalized 0..1
  reasons: string[];
  featureSnapshotHash: string;
  strategyVersion: string;
}
```

The agent function must not fetch data, call an LLM, or write to the database. The orchestration layer supplies one frozen input snapshot, invokes each strategy, validates output, and persists the result.

### Responsibilities

- **SCOUT:** candidate quality and early activity acceleration.
- **ORACLE:** statistical trend, volatility, and mean-reversion analysis.
- **SENTINEL:** liquidity, concentration, data quality, and abnormal activity risk.
- **MOMENTUM:** volume/transaction acceleration and price structure.
- **CONTRARIAN:** adversarial review of the other signals; can veto or lower confidence when evidence conflicts.

CONTRARIAN must not simply call an LLM to disagree. Its first version uses explicit contradiction rules and missing-evidence checks.

## 6. Prediction integrity

A prediction record is immutable and includes:

- token mint and pair address
- agent and strategy version
- created-at timestamp (UTC)
- horizon and expiry timestamp
- observed reference price and quote currency
- direction and confidence
- feature snapshot / snapshot hash
- reasons and data quality flags

The evaluator runs only after expiry and uses the first valid observed price at or after the horizon, with a documented tolerance window. Store the observation timestamp and provider. Never use data that arrived before the prediction timestamp but was indexed afterward without preserving its source timestamp.

## 7. Scoring

Publish multiple metrics rather than one opaque score:

- directional accuracy
- average forward return by direction
- Brier score for confidence calibration
- worst adverse excursion / drawdown proxy
- sample count and coverage
- abstention / no-signal rate

Do not publish a winning rank until the agent meets a minimum sample threshold. Show 5m, 15m, 1h, and 4h leaderboards separately. Paper results are not live-trading performance.

## 8. Suggested D1 entities

- `tokens`
- `pairs`
- `market_snapshots`
- `onchain_snapshots`
- `agent_runs`
- `predictions`
- `prediction_outcomes`
- `agent_score_aggregates`
- `provider_usage`

Use UTC timestamps, integer Unix milliseconds or ISO timestamps consistently, decimal strings for token prices/amounts, and unique keys for provider event deduplication.

## 9. Security

- Store API keys as Worker secrets; never commit `.dev.vars`, tokens, or production secrets.
- Keep all provider calls server-side.
- Apply per-provider rate budgets, timeouts, retries with jitter, and circuit breakers.
- Public API responses must not expose secrets or raw provider credentials.
- No wallet connection, private keys, swap execution, or user funds in MVP.
