# Market data ingestion

## Pipeline

The Worker separates discovery, enrichment, independent price checks, OHLCV and on-chain validation. There is no public endpoint that starts an ingestion run; only the scheduled handler and internal tests can invoke it.

1. **Discovery:** DEX Screener profile/boost feeds and GeckoTerminal new/trending pools are fetched independently. Non-Solana records and invalid mint/pool addresses are rejected. Boost candidates retain a promotional label.
2. **Candidate persistence:** tokens and source records are upserted before enrichment. Discovery keys prevent duplicate source records.
3. **Pair enrichment:** DEX Screener receives batches of at most 30 mints. All relevant pools are retained; pool addresses are deduplicated.
4. **Primary pool:** per token, only a pool with a valid positive provider price observation and liquidity above the configurable minimum is eligible. The highest-liquidity eligible pool wins; ties are broken by pool address. The reason is persisted in `token_pools.primary_reason`. A liquid pool with no usable price cannot become primary.
5. **Observations:** provider-specific observations are append-only and preserve raw response JSON, fetched time, provider, quality state and source metadata.
6. **Price cross-check:** Jupiter V3 is queried in batches and compared with a recent DEX Screener observation for the same mint. Discrepancies above the configured threshold are retained with both observation IDs; neither price is averaged or silently overwritten.
7. **OHLCV:** GeckoTerminal is queried for the selected primary-pool watchlist. Only actual returned candles are stored.
8. **Mint validation:** Helius validates a bounded number of selected mint accounts, only when its optional key is present.
9. **Finalization:** one immutable snapshot per token/run is persisted with the normalized view, each independent provider observation (price, pool, timestamp and quality flags), and the on-chain mint validation state as observed at capture time. The run summary is completed, provider errors are counted and the stage lease is released.

Provider errors are isolated with `Promise.allSettled` where independent discovery sources run concurrently. A failed provider does not erase successful results from another provider.

## Scheduled stages

The Cloudflare Worker declares these cron expressions:

| Cron UTC | Stage | Default work |
|---|---|---|
| `*/5 * * * *` | DEX discovery/enrichment | Profiles, boosts and batched token pairs |
| `1-59/5 * * * *` | Jupiter cross-check | Up to 10 never-checked/oldest-checked mints |
| `2-59/5 * * * *` | GeckoTerminal | New/trending pools and up to one primary-pool OHLCV request |
| `0 3 * * *` | Helius + cleanup | One mint validation if configured, then cache/usage/run cleanup |

The offsets stagger provider traffic. These are conservative starting values and should be reduced if Cloudflare CPU/subrequest or provider quota metrics show pressure. Cron schedules do not guarantee that all sources return candidates every run.

The full combined pipeline mode exists for deterministic integration tests and manual diagnostics. Production Cron uses the staged modes to keep per-invocation work bounded.

## Locks and idempotency

Each stage acquires a D1 lease in `ingestion_locks` with a 240-second expiry. A run skips if another instance owns the same stage lock. Expired leases can be reclaimed atomically. Release is conditional on the lock owner. Candidate, source, pool, link and candle writes use unique keys/upserts to make replays safe. Market observations and snapshots are append-only; a provider/mint/pool/fetchedAt observation tuple is idempotent and snapshots are unique by ingestion run + mint. Re-running a stage does not rewrite existing observation history.

Different provider stages have separate lock keys so their scheduled work can proceed independently. Keep each stage within its request and CPU budget; do not increase candidate, page or pool limits without observing runtime metrics first.

## Persistent quotas, cache and retry

- Provider request counts are stored in D1 by provider, endpoint and time bucket.
- Provider-wide and endpoint-specific budgets are checked atomically before HTTP requests.
- Provider health stores success/error timestamps, HTTP status, consecutive errors and cooldown state.
- Cache payloads and expiry are stored in D1 and keyed by provider/resource/request parameters.
- Cached data is used while fresh; when a request fails or a provider is cooling down, expired cached data may be returned marked stale.
- HTTP 429 is not retried immediately. `Retry-After` is parsed and persisted as a cooldown.
- 5xx failures receive a bounded retry with exponential delay and jitter where the provider budget permits it. Jupiter is explicitly configured for one attempt because its Free/keyless quota is one reservation per second/two-second window; it uses stale cache or waits for the next scheduled stage rather than retrying inside the same window.
- Provider request timeout defaults to 8 seconds.

## Initial run budgets

- Candidate cap: 10 per run.
- Gecko discovery pages: 1 per endpoint/run (configurable to at most 3).
- Selected OHLCV pools: 1 per run.
- Helius validations: 1 per daily run.
- Jupiter rotation window: a mint is checked again after one hour; never-checked and oldest-checked tokens are selected first.

These are deliberately small for a free-plan deployment. They are configuration defaults, not provider guarantees.

## Failure and recovery

A failed request updates provider health and increments usage errors. 429 pauses future requests until cooldown expiry. The last valid cache entry may still be returned with quality `stale`. The next scheduled stage retries after cooldown without blocking the other providers. A skipped lock or disabled stage is reflected as a skipped ingestion run, not a fabricated success observation.

Use `GET /api/data/providers` and `GET /api/data/ingestion-runs` to inspect operation. Do not manually trigger external provider calls from the public frontend.


Each frozen snapshot carries a `snapshot_schema_version` (currently `1.0`). Consumers should branch on this version rather than assuming later schema additions are backwards-compatible.

The scheduled provider stages merge their current pool feed with the previously selected primary pool and its latest persisted DEX Screener/GeckoTerminal observations. Current non-null provider metrics take precedence; omitted optional metrics may fall back only to a still-fresh persisted observation. Observations older than 15 minutes are marked stale and cannot qualify a pool as primary.


## Simulation-first development mode

The simulation API is available at:

- `GET /api/simulation/market` — deterministic synthetic assets, normalized market metrics and OHLC candles.
- `GET /api/simulation/agents` — executes all five deterministic strategies against the same generated market snapshots and returns their signals.

Supported scenarios are `bull`, `bear`, `volatile` and `sideways`. The `seed` parameter makes the generated market path repeatable; `points` controls history length. Responses include `isSimulated: true` and a disclaimer. Synthetic mint and pool addresses are fixtures only; they must never be treated as real on-chain assets or used to claim live performance.

External provider ingestion is disabled by default during this stage. No DEX Screener, GeckoTerminal, Jupiter or Helius request should be made by scheduled ingestion until the simulator is wired into the shared ingestion/agent/evaluation pipeline and the real-provider mode is explicitly re-enabled. The daily Cron is retained only for maintenance/retention cleanup.
