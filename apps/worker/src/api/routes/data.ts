import { Hono } from 'hono';
import {
  mintAddressSchema,
  observationsQuerySchema,
  ohlcvQuerySchema,
  tokenListQuerySchema,
} from '@agent-arena/shared';
import { z } from 'zod';
import type { WorkerEnv } from '../../env.js';
import { MarketDataRepository } from '../../modules/market-data/repository.js';
import { getMarketDataConfig } from '../../modules/market-data/config.js';
import { failure, success } from '../../utils/responses.js';

const ingestionRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const snapshotsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const dataRoutes = new Hono<WorkerEnv>();

dataRoutes.get('/data/providers', async (c) => {
  const repository = new MarketDataRepository(c.env.DB);
  const config = getMarketDataConfig(c.env);
  const [providers, summary] = await Promise.all([
    repository.providerStatuses(config),
    repository.marketDataSummary(),
  ]);
  return success(c, {
    enabled: config.ingestionEnabled,
    discoveryEnabled: config.discoveryEnabled,
    lastRunAt: summary.lastRunAt,
    lastRunStatus: summary.lastRunStatus,
    tokensCount: summary.tokensCount,
    poolsCount: summary.poolsCount,
    observationsCount: summary.observationsCount,
    degradedProviders: providers.filter((provider) =>
      ['degraded', 'rate_limited', 'unavailable'].includes(provider.status),
    ).map((provider) => provider.provider),
    providers,
  });
});

dataRoutes.get('/tokens', async (c) => {
  const query = tokenListQuerySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Token list query parameters are invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const result = await repository.listTokens(query.data);
  return success(c, {
    items: result.items,
    pagination: {
      limit: query.data.limit,
      offset: query.data.offset,
      total: result.total,
      hasMore: query.data.offset + result.items.length < result.total,
    },
    sort: query.data.sort,
    order: query.data.order,
  });
});

dataRoutes.get('/tokens/:mint/observations', async (c) => {
  const mint = mintAddressSchema.safeParse(c.req.param('mint'));
  if (!mint.success) return failure(c, 'INVALID_MINT_ADDRESS', 'The supplied mint address is invalid.', 400);
  const query = observationsQuerySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Observation query parameters are invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const result = await repository.observations(
    mint.data,
    query.data.limit,
    query.data.offset,
    query.data.provider,
  );
  return success(c, {
    items: result.items,
    pagination: {
      limit: query.data.limit,
      offset: query.data.offset,
      total: result.total,
      hasMore: query.data.offset + result.items.length < result.total,
    },
  });
});

dataRoutes.get('/tokens/:mint/snapshots', async (c) => {
  const mint = mintAddressSchema.safeParse(c.req.param('mint'));
  if (!mint.success) return failure(c, 'INVALID_MINT_ADDRESS', 'The supplied mint address is invalid.', 400);
  const query = snapshotsQuerySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Snapshot query parameters are invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const result = await repository.snapshots(mint.data, query.data.limit, query.data.offset);
  return success(c, {
    items: result.items,
    pagination: {
      limit: query.data.limit,
      offset: query.data.offset,
      total: result.total,
      hasMore: query.data.offset + result.items.length < result.total,
    },
  });
});

dataRoutes.get('/tokens/:mint', async (c) => {
  const mint = mintAddressSchema.safeParse(c.req.param('mint'));
  if (!mint.success) return failure(c, 'INVALID_MINT_ADDRESS', 'The supplied mint address is invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const [token, snapshot] = await Promise.all([
    repository.tokenDetail(mint.data),
    repository.getLatestSnapshot(mint.data),
  ]);
  if (!token) return failure(c, 'TOKEN_NOT_FOUND', 'No discovered token matches the supplied mint.', 404);
  return success(c, { ...token, latestSnapshot: snapshot });
});

dataRoutes.get('/pools/:address/ohlcv', async (c) => {
  const address = mintAddressSchema.safeParse(c.req.param('address'));
  if (!address.success) return failure(c, 'INVALID_POOL_ADDRESS', 'The supplied pool address is invalid.', 400);
  const query = ohlcvQuerySchema.extend({ mint: mintAddressSchema.optional() }).safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'OHLCV query parameters are invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const mintAddress = query.data.mint ?? await repository.poolBaseMint(address.data);
  if (!mintAddress) return failure(c, 'POOL_NOT_FOUND', 'No discovered pool matches the supplied address.', 404);
  if (!(await repository.poolHasMint(address.data, mintAddress))) {
    return failure(c, 'MINT_NOT_IN_POOL', 'The supplied mint is not a base or quote token of this pool.', 400);
  }

  const candles = await repository.candles(
    address.data,
    mintAddress,
    query.data.timeframe,
    query.data.limit,
    query.data.before,
  );
  return success(c, {
    poolAddress: address.data,
    mintAddress,
    timeframe: query.data.timeframe,
    items: candles,
    pagination: {
      limit: query.data.limit,
      before: query.data.before ?? null,
      hasMore: candles.length === query.data.limit,
    },
  });
});

dataRoutes.get('/data/ingestion-runs', async (c) => {
  const query = ingestionRunsQuerySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Ingestion run query parameters are invalid.', 400);

  const repository = new MarketDataRepository(c.env.DB);
  const result = await repository.ingestionRuns(query.data.limit, query.data.offset);
  return success(c, {
    items: result.items,
    pagination: {
      limit: query.data.limit,
      offset: query.data.offset,
      total: result.total,
      hasMore: query.data.offset + result.items.length < result.total,
    },
  });
});

export { dataRoutes };
