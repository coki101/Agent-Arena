# Market data quality

## States

- `valid`: required values for the observation are present and passed numeric/address checks.
- `partial`: a provider returned useful information but one or more important fields are unavailable.
- `stale`: data came from an expired cache or its known freshness window was exceeded.
- `conflicted`: valid, sufficiently time-aligned providers disagree beyond the configured threshold.
- `invalid`: the record contains an invalid mint/pool/price or violates basic semantic validation.
- `unavailable`: the provider cannot currently provide the requested record (including optional Helius without credentials).

Provider operational health is separate from the quality status of an individual observation.

## Numeric rules

Normalizers preserve missing values as `null`. They reject non-finite numbers, negative values for metrics that cannot be negative, empty numeric strings and invalid decimals. Price-change percentages can be negative. Prices stored as text preserve the provider's raw decimal representation where available; read models convert only finite values to numbers.

A missing price is not zero. A Jupiter omission is recorded in `provider_token_status` as `omitted`, without assigning a synthetic price or unknown reason.

## Pool selection

All relevant pools are retained. The primary pool is selected deterministically by:

1. Valid Solana pool/base/quote addresses.
2. Non-null finite liquidity at or above `DATA_MIN_PRIMARY_POOL_LIQUIDITY_USD` (default USD 100).
3. Highest reported USD liquidity.
4. Lexicographically smallest pool address as a stable tie break.

The selection reason is stored. Prices from different pools are not merged or averaged. A token without an eligible primary pool remains without a primary pool; its snapshot stores `pool: null`.

## Provider semantics and provenance

- DEX Screener `priceUsd` applies only to the base mint.
- GeckoTerminal can provide separate base-token and quote-token USD prices; each is stored against the corresponding mint when actually returned.
- Jupiter V3 is an independent current price without a single pool address. `blockId` is retained; `createdAt` is not treated as the price's observation time.
- Helius establishes account/mint metadata only. It is not a market-price or holder-distribution source.
- DEX Screener and Jupiter do not supply a trusted market observation timestamp in the fields used here. `fetchedAt` is the time Agent Arena fetched the response; `sourceTimestamp` stays null.

Raw provider payloads are retained with each observation for audit. Secrets and API-key-bearing request URLs are not written to the raw payload.

## Price discrepancy

The configurable default `PRICE_CONFLICT_THRESHOLD_PERCENT=5` is an operational engineering threshold, not a claim about a universal market tolerance.

For positive prices (P_1) and (P_2), the implementation uses symmetric percentage difference against their midpoint:

`abs(P1 - P2) / ((P1 + P2) / 2) * 100`

A comparison is made only when both values are positive and fetched within 90 seconds of one another. When the difference exceeds the threshold:

- Both observations remain stored.
- Both observations are marked `conflicted` with `PRICE_CONFLICT`.
- A `price_discrepancies` row records both prices, difference, provider IDs, observation IDs and the threshold.
- No average or silent overwrite is performed.

A provider disagreement is evidence of a discrepancy, not proof that one provider is wrong.

## OHLCV integrity

OHLCV values are only inserted from GeckoTerminal's returned candle rows. Duplicate keys, future timestamps, invalid/non-finite values and invalid high/low ranges are rejected. The unique key includes pool, mint, provider, timeframe and timestamp. No synthetic missing intervals, 1-minute bars from 5-minute bars, or interpolation is generated.

## Freshness

A market snapshot calculates age from the selected observation's fetch time. DEX/Jupiter do not supply the source timestamp used by this implementation, so this is ingestion age, not a provider-guaranteed exchange timestamp. The default quality freshness window is 180 seconds for snapshot selection; provider cache TTLs are separately configured.

Stale observations cannot qualify a pool as primary. The selector requires a positive finite price observation for the same mint and pool, an observation quality other than invalid/unavailable/stale, and liquidity at or above the configured minimum. Scheduled stages include the currently selected persisted pool and its latest provider observations, so a feed-local view cannot erase a better pool from another provider.
