# Market data providers

Verification date for endpoint shapes and published limits: **31 December 2026**. Provider quotas and terms can change; the values below are conservative application budgets, not service guarantees.

## Provider roles

| Provider | Role in Agent Arena | Required key | Adapter status in this branch |
|---|---|---:|---|
| DEX Screener | Candidate discovery, pairs, liquidity and DEX market snapshots | No | Implemented |
| GeckoTerminal | New/trending pools, pool metadata and OHLCV | No | Implemented |
| Jupiter Price API V3 | Independent current-price cross-check | No; free key optional | Implemented |
| Helius RPC | Selective mint-account validation | Yes, optional | Implemented; disabled without key |

The system does not treat any single feed as the universe of Solana tokens. Discovery feeds are partial and provider filtering/visibility can change.

## DEX Screener

Base URL: `https://api.dexscreener.com`

Implemented requests:

- `GET /token-profiles/latest/v1`: latest token profiles, filtered to `chainId === "solana"`.
- `GET /token-boosts/latest/v1`: latest promotions. Stored with `is_promoted = 1` and `discoveryType = token_boost_latest`; this is promotional activity, not organic demand.
- `GET /tokens/v1/solana/{comma-separated-mints}`: batched pair lookup, chunks of at most 30 mints.

The adapter validates the response with Zod, rejects malformed base58 addresses and non-Solana pairs, deduplicates pools by pool address and preserves the DEX identifier, pool creation time, liquidity, volume, transactions and price changes when returned.

**Price semantics:** DEX Screener's `priceUsd` is the USD price of the pair's **base token**. The adapter writes it only against `baseToken.address`. It never assigns that value to the quote mint. Missing price/liquidity remains `null`.

Application budgets are 50 requests/minute per profile/boost endpoint and 250 requests/minute for the batched token-pairs endpoint. Jupiter, GeckoTerminal and Helius additionally enforce a provider-wide D1 budget so multiple endpoints cannot exceed the combined budget. These are deliberately below published endpoint limits and are persisted in D1 per endpoint.

Official docs: [DEX Screener API reference](https://docs.dexscreener.com/api/reference).

## GeckoTerminal

Base URL: `https://api.geckoterminal.com/api/v2`

The client sends the documented versioned JSON Accept header and uses:

- `GET /networks/solana/new_pools` with `page` and `include=base_token,quote_token,dex`.
- `GET /networks/solana/trending_pools` with a supported duration and the same includes.
- `GET /networks/solana/pools/{pool_address}` for a selected pool.
- `GET /networks/solana/pools/{pool_address}/ohlcv/{timeframe}` for observed candles.

Discovery is paginated with `GECKOTERMINAL_MAX_DISCOVERY_PAGES`; the default is one page and the configured maximum is three. This is intentionally bounded to protect the public beta API budget. All discovered pools are deduplicated and all relevant non-stable base/quote tokens are candidates.

OHLCV aggregation is mapped without fabricating intervals: `minute_1`, `minute_5`, `minute_15`, `hour_1`, `hour_4`, `day_1`. The API requests the matching timeframe and aggregate. Invalid OHLC rows, duplicates, future timestamps and candles whose high/low do not contain open/close are discarded. No resampling or interpolation is performed.

The application uses a shared 8-request/minute D1 budget and an 8-request/minute endpoint budget. It caches responses and only requests historical data for a small selected-pool watchlist (one pool/run by default). Treat the public API as beta and subject to change.

Official docs: [GeckoTerminal API v2](https://api.geckoterminal.com/docs/index.html).

## Jupiter Price API V3

Base URL: `https://api.jup.ag`

Implemented request:

- `GET /price/v3?ids={comma-separated-mints}`, chunked at the documented maximum of 50 mints.

The optional `JUPITER_API_KEY` is sent in the `x-api-key` header and is never returned by an API route or written to logs. Without a key, the public keyless request budget is used. The application allows one request per two seconds without a key and one request per second with a key; it sends at most ten candidates in the default scheduled stage.

The adapter preserves `usdPrice`, `blockId`, `decimals`, `priceChange24h` and `liquidity` when supplied. `priceChange24h` is a percentage and is not multiplied by 100. `createdAt` is not used as a price observation timestamp. Jupiter's response is aggregated market-price data and has no pool ID, so `poolAddress` is `null`.

A mint absent from the returned object is stored as provider status `omitted`; it is not assigned price zero and no omission reason is invented. V3 is a current-price endpoint, not an OHLCV source.

Official docs: [Jupiter Price API](https://developers.jup.ag/docs/price).

## Helius RPC

Endpoint: `https://mainnet.helius-rpc.com/?api-key=...`

Implemented RPC methods, called only for a small selected set:

- `getAccountInfo` with `encoding: "jsonParsed"` and confirmed commitment.
- `getTokenSupply` with confirmed commitment.

The adapter accepts only the SPL Token and Token-2022 program owners and a parsed mint account. It stores decimals, raw supply string, mint authority and freeze authority. It does not derive holder concentration, holder ownership, token price or trading activity. No `getTokenLargestAccounts` data is represented as a holder distribution.

`HELIUS_API_KEY` is optional. When absent, the provider is reported as `missing_credentials` and no network request is made. The default schedule validates at most one candidate per day. Each RPC method's budget is persisted; credit consumption is not reported because the provider response does not return a reliable per-call credit counter.

Official docs: [Helius RPC](https://www.helius.dev/docs) · [Helius pricing](https://www.helius.dev/pricing).

## Disable a provider

Set its corresponding Worker variable to `false`:

- `DEX_SCREENER_ENABLED`
- `GECKOTERMINAL_ENABLED`
- `JUPITER_ENABLED`
- `HELIUS_ENABLED`

Disabling one provider does not disable independent providers. To stop all market-data jobs, set `DATA_INGESTION_ENABLED=false`; discovery can be independently stopped with `DATA_DISCOVERY_ENABLED=false`.

## Manual live verification

Run `npm run providers:check` from the repository root. This is a low-volume, manual check and is not part of CI. Set `MARKET_DATA_TEST_MINT` to choose another sample mint. Set `JUPITER_API_KEY` or `HELIUS_API_KEY` only in the local shell or as Cloudflare Worker Secrets. Helius is reported as skipped when no key is present.
