# Market data database

## Migrations

- `0001_initial_schema.sql`: Phase 0 system metadata, agent catalogue and system events.
- `0002_market_data.sql`: additive Phase 1 tables. Phase 0 is not rewritten or dropped.

Apply locally:

~~~sh
npm run db:migrate:local
npm run db:seed:local
npm run db:verify:local
~~~

Production migration is an explicit release action and must not run from a Phase 1 feature branch before review/approval.

## Tables

| Table | Purpose |
|---|---|
| `tokens` | Solana mint identity, metadata and on-chain validation result |
| `pools` | Every discovered DEX pool with base/quote mints and source metadata |
| `token_sources` | Provider/discovery provenance, including promotional labels |
| `token_pools` | Many-to-many token/pool relationship and primary-pool reason |
| `market_observations` | Append-only provider-specific price/liquidity/volume/quality/raw response |
| `price_discrepancies` | Auditable independent provider comparisons |
| `market_snapshots` | Frozen normalized market snapshot per token/run, unique by ingestion run and mint |
| `ohlcv_candles` | Provider candles keyed by pool, mint, timeframe and timestamp |
| `provider_cache` | Persistent HTTP response cache, expiry and validators |
| `ingestion_runs` | Stage status and counts/errors per scheduled run |
| `provider_usage` | Atomic provider/endpoint/time-bucket quota counters |
| `provider_health` | Operational status, last success/error and cooldown |
| `provider_token_status` | Per-mint provider states such as available, omitted and error |
| `ingestion_locks` | Stage lease and owner for duplicate-execution prevention |
| `api_rate_limits` | Hashed-client API request counters |
| Phase 0 tables | `agents`, `system_events`, `system_metadata` remain intact |

## Keys and indexes

- `tokens.mint_address` and `pools.pool_address` are primary keys.
- `token_sources` is unique by mint/provider/discovery type.
- `token_pools` is unique by mint/pool.
- OHLCV is unique by pool/mint/provider/timeframe/timestamp.
- Provider cache keys are unique.
- Provider budget rows are unique by provider/endpoint/time bucket.
- Stage lock key is unique.
- API rate counter key is unique by hashed client/route/minute.

Indexes cover token last-seen/validation, pool base/quote mint, market observations by mint/pool/provider and fetched time, OHLCV time series, cache expiry, ingestion runs, provider usage and rate-limit buckets.

## Query and write behavior

All API/user parameters are validated with Zod and bound to prepared SQL statements. Variable sort clauses are selected from a hard-coded allowlist. Writes are batched in bounded chunks (normally 20–40 statements per D1 batch). Observation and snapshot records are append-only. Idempotent upserts apply to token/source/pool/link data; candle conflicts are ignored using the unique observation key.

## Retention and audit

The scheduled daily cleanup removes expired cache, provider usage, provider token-status history, old completed ingestion runs, expired leases and old public API rate-limit buckets. It does **not** delete market observations, price discrepancies, frozen snapshots or OHLCV candles. Those records can be required for later prediction evaluation; any future pruning must be an explicit, reviewed policy. Phase 0 scheduler events are retained until a separate system-event policy is approved.

D1's free-plan read/write/storage quota is finite. Keep candidate caps, request budgets and historical pool selection conservative. Monitor database size and row counts before increasing ingestion frequency.
