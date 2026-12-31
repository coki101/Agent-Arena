import { Hono } from 'hono';
import { systemStatusSchema } from '@agent-arena/shared';
import type { MarketDataSystemSummary } from '@agent-arena/shared';
import type { WorkerEnv } from '../../env.js';
import { checkDatabase } from '../../services/database-health.js';
import { getMarketDataConfig } from '../../modules/market-data/config.js';
import { MarketDataRepository } from '../../modules/market-data/repository.js';
import { success } from '../../utils/responses.js';

const systemRoutes = new Hono<WorkerEnv>();

systemRoutes.get('/system/status', async (c) => {
  const checkedAt = new Date().toISOString();
  const database = await checkDatabase(c.env.DB);
  const marketRepository = new MarketDataRepository(c.env.DB);
  const config = getMarketDataConfig(c.env);

  let marketData: MarketDataSystemSummary = {
    enabled: config.ingestionEnabled,
    lastRunAt: null as string | null,
    lastRunStatus: null as string | null,
    tokensCount: 0,
    poolsCount: 0,
    observationsCount: 0,
    providers: [],
  };

  if (database.status === 'healthy') {
    try {
      const [summary, providers] = await Promise.all([
        marketRepository.marketDataSummary(),
        marketRepository.providerStatuses(config),
      ]);
      marketData = {
        enabled: config.ingestionEnabled,
        ...summary,
        providers,
      };
    } catch {
      // The API and D1 health check remain available if Phase 1 tables are not migrated yet.
    }
  }

  const degradedProvider = marketData.providers.some((provider) =>
    ['degraded', 'rate_limited', 'unavailable'].includes(provider.status),
  );
  const degradedRun = marketData.lastRunStatus === 'partial' || marketData.lastRunStatus === 'failed';
  const overallStatus = database.status !== 'healthy' || degradedProvider || degradedRun ? 'degraded' : 'healthy';

  const status = {
    status: overallStatus,
    api: {
      status: 'healthy',
      message: 'The API Worker is responding.',
    },
    database: {
      status: database.status,
      message: database.message,
    },
    workersAI: {
      configured: Boolean(c.env.AI),
      inferenceChecked: false,
    },
    environment: c.env.APP_ENV,
    lastCheckedAt: checkedAt,
    marketData,
  } as const;

  return success(c, systemStatusSchema.parse(status));
});

export { systemRoutes };
