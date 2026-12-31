import type { WorkerEnv } from '../../env.js';
import { getMarketDataConfig } from './config.js';
import { MarketDataRepository } from './repository.js';
import { DexScreenerClient } from './providers/dexscreener/client.js';
import { GeckoTerminalClient } from './providers/geckoterminal/client.js';
import { JupiterPriceClient } from './providers/jupiter/client.js';
import { HeliusRpcClient } from './providers/helius/client.js';
import { selectPrimaryPools, comparePrices, isTimestampFresh } from './quality.js';
import { ProviderHttpError } from './http-client.js';
import type { DiscoveryCandidate, IngestionMetrics, NormalizedObservation, NormalizedPool } from './types.js';
import { isValidSolanaAddress } from './normalizers/numbers.js';
import { runAgentStrategies } from '../agents/engine.js';
import { AgentSignalRepository } from '../agents/repository.js';

const COMMON_QUOTE_MINTS = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

const dedupeCandidates = (candidates: DiscoveryCandidate[]): DiscoveryCandidate[] => {
  const unique = new Map<string, DiscoveryCandidate>();
  for (const candidate of candidates) {
    if (!isValidSolanaAddress(candidate.mintAddress)) continue;
    const key = `${candidate.mintAddress}:${candidate.provider}:${candidate.discoveryType}`;
    const current = unique.get(key);
    if (!current) {
      unique.set(key, candidate);
      continue;
    }
    unique.set(key, {
      ...current,
      name: current.name ?? candidate.name,
      symbol: current.symbol ?? candidate.symbol,
      isPromoted: current.isPromoted || candidate.isPromoted,
      metadata: { ...current.metadata, ...candidate.metadata },
    });
  }
  return [...unique.values()];
};

const addPoolTokensAsCandidates = (
  pools: NormalizedPool[],
  source: 'dexscreener' | 'geckoterminal',
  fetchedAt: string,
): DiscoveryCandidate[] => {
  const result: DiscoveryCandidate[] = [];
  for (const pool of pools) {
    for (const side of ['base', 'quote'] as const) {
      const mintAddress = side === 'base' ? pool.baseMint : pool.quoteMint;
      if (COMMON_QUOTE_MINTS.has(mintAddress)) continue;
      const name = side === 'base' ? pool.baseName : pool.quoteName;
      const symbol = side === 'base' ? pool.baseSymbol : pool.quoteSymbol;
      result.push({
        mintAddress,
        name,
        symbol,
        provider: source,
        discoveryType: source === 'dexscreener' ? 'pair_token' : 'pool_token',
        isPromoted: false,
        metadata: { poolAddress: pool.address, dexId: pool.dexId, discoveredAt: fetchedAt },
      });
    }
  }
  return result;
};

const appendError = (
  metrics: IngestionMetrics,
  provider: string,
  error: unknown,
): void => {
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'PROVIDER_STEP_FAILED';
  const message = error instanceof Error ? error.message : 'Provider step failed.';
  metrics.errors.push({ provider, code, message: message.slice(0, 240) });
  metrics.errorsCount += 1;
};

const markStale = (observation: NormalizedObservation, stale: boolean): NormalizedObservation => {
  if (!stale) return observation;
  return {
    ...observation,
    qualityStatus: 'stale',
    qualityFlags: [...observation.qualityFlags, 'STALE_PROVIDER_CACHE'],
  };
};

export interface IngestionRunResult {
  runId: string;
  status: 'completed' | 'partial' | 'failed' | 'skipped';
  metrics: IngestionMetrics;
}

export type IngestionStage = 'full' | 'dex_discovery' | 'gecko_discovery' | 'jupiter_crosscheck' | 'helius_validation';

export interface IngestionProviderClients {
  dex: Pick<DexScreenerClient, 'enabled' | 'getLatestProfiles' | 'getLatestBoosts' | 'getPoolsForMints'>;
  gecko: Pick<GeckoTerminalClient, 'enabled' | 'discoverNewPools' | 'discoverTrendingPools' | 'getOhlcv'>;
  jupiter: Pick<JupiterPriceClient, 'enabled' | 'getPrices'>;
  helius: Pick<HeliusRpcClient, 'enabled' | 'validateMint'>;
}

export interface IngestionDependencies {
  repository: MarketDataRepository;
  providers: IngestionProviderClients;
}

export const runMarketDataIngestion = async (
  env: WorkerEnv['Bindings'],
  options: { jobType?: string; runId?: string; stage?: IngestionStage; dependencies?: IngestionDependencies } = {},
): Promise<IngestionRunResult> => {
  const config = getMarketDataConfig(env);
  const stage = options.stage ?? 'full';
  const runDex = stage === 'full' || stage === 'dex_discovery';
  const runGecko = stage === 'full' || stage === 'gecko_discovery';
  const runJupiter = stage === 'full' || stage === 'jupiter_crosscheck';
  const runHelius = stage === 'full' || stage === 'helius_validation';
  const runDiscovery = runDex || runGecko;
  const repository = options.dependencies?.repository ?? new MarketDataRepository(env.DB);
  const runId = options.runId ?? crypto.randomUUID();
  const lockOwner = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const metrics: IngestionMetrics = {
    tokensDiscovered: 0,
    poolsDiscovered: 0,
    observationsSaved: 0,
    candlesSaved: 0,
    errorsCount: 0,
    providersUsed: [],
    errors: [],
  };

  if (!config.ingestionEnabled) {
    return { runId, status: 'skipped', metrics };
  }

  const lockKey = `market-data-ingestion:${stage}`;
  const acquired = await repository.acquireLock(lockKey, lockOwner, 240);
  if (!acquired) {
    return { runId, status: 'skipped', metrics: { ...metrics, errors: [{ provider: 'system', code: 'INGESTION_LOCKED', message: 'Another ingestion run holds the active lease.' }], errorsCount: 1 } };
  }

  let runStarted = false;
  const recordProviderError = async (provider: 'dexscreener' | 'geckoterminal' | 'jupiter' | 'helius', error: unknown) => {
    appendError(metrics, provider, error);
    const code = error instanceof ProviderHttpError ? error.code : 'PROVIDER_STEP_FAILED';
    await repository.setProviderHealth({
      provider,
      enabled: true,
      status: code === 'HTTP_429' || code === 'LOCAL_BUDGET_EXHAUSTED' ? 'rate_limited' : 'degraded',
      statusCode: error instanceof ProviderHttpError ? error.statusCode : null,
      errorCode: code,
    }).catch(() => undefined);
  };

  try {
    await repository.startRun(runId, options.jobType ?? stage, startedAt);
    runStarted = true;
    const dex = options.dependencies?.providers.dex ?? new DexScreenerClient(env, repository);
    const gecko = options.dependencies?.providers.gecko ?? new GeckoTerminalClient(env, repository);
    const jupiter = options.dependencies?.providers.jupiter ?? new JupiterPriceClient(env, repository);
    const helius = options.dependencies?.providers.helius ?? new HeliusRpcClient(env, repository);
    if (stage === 'helius_validation' && !helius.enabled) {
      await repository.finishRun({
        id: runId,
        completedAt: new Date().toISOString(),
        status: 'skipped',
        metrics,
      });
      return { runId, status: 'skipped', metrics };
    }

    const discoveredCandidates: DiscoveryCandidate[] = [];
    const discoveredPools: NormalizedPool[] = [];
    const discoveryObservations: NormalizedObservation[] = [];

    if (config.discoveryEnabled && runDiscovery) {
      if (runDex && dex.enabled) {
        metrics.providersUsed.push('dexscreener');
        const [profiles, boosts] = await Promise.allSettled([
          dex.getLatestProfiles(),
          dex.getLatestBoosts(),
        ]);
        if (profiles.status === 'fulfilled') discoveredCandidates.push(...profiles.value.candidates);
        else await recordProviderError('dexscreener', profiles.reason);
        if (boosts.status === 'fulfilled') discoveredCandidates.push(...boosts.value.candidates);
        else await recordProviderError('dexscreener', boosts.reason);
      }

      if (runGecko && gecko.enabled) {
        metrics.providersUsed.push('geckoterminal');
        const [newPools, trendingPools] = await Promise.allSettled([
          gecko.discoverNewPools(),
          gecko.discoverTrendingPools('24h'),
        ]);
        if (newPools.status === 'fulfilled' && newPools.value) {
          discoveredCandidates.push(...newPools.value.candidates);
          discoveredPools.push(...newPools.value.pools);
          discoveryObservations.push(...newPools.value.observations.map((observation) => markStale(observation, newPools.value?.stale ?? false)));
        } else if (newPools.status === 'rejected') {
          await recordProviderError('geckoterminal', newPools.reason);
        }
        if (trendingPools.status === 'fulfilled' && trendingPools.value) {
          discoveredCandidates.push(...trendingPools.value.candidates);
          discoveredPools.push(...trendingPools.value.pools);
          discoveryObservations.push(...trendingPools.value.observations.map((observation) => markStale(observation, trendingPools.value?.stale ?? false)));
        } else if (trendingPools.status === 'rejected') {
          await recordProviderError('geckoterminal', trendingPools.reason);
        }
      }
    }

    const uniqueDiscovered = dedupeCandidates(discoveredCandidates);
    const existingRecords = stage === 'jupiter_crosscheck'
      ? await repository.tokenRecordsForProviderRefresh(
          'jupiter',
          config.maxCandidatesPerRun,
          3_600,
        )
      : !runDiscovery
        ? await repository.recentTokenRecords(config.maxCandidatesPerRun)
        : [];
    const existingCandidates: DiscoveryCandidate[] = existingRecords.map((record) => ({
      mintAddress: record.mintAddress,
      name: record.name,
      symbol: record.symbol,
      provider: stage === 'helius_validation' ? 'helius' : 'jupiter',
      discoveryType: 'existing_token_refresh',
      isPromoted: false,
      metadata: { decimals: record.decimals },
    }));
    const stageCandidates = runDiscovery ? uniqueDiscovered : existingCandidates;
    const rankedMints = [...new Set(stageCandidates.map((candidate) => candidate.mintAddress))];
    const boundedMints = new Set(rankedMints.slice(0, config.maxCandidatesPerRun));
    const boundedCandidates = stageCandidates.filter((candidate) => boundedMints.has(candidate.mintAddress));
    if (runDiscovery) {
      await repository.upsertCandidates(boundedCandidates, new Date().toISOString());
    }
    metrics.tokensDiscovered = new Set(uniqueDiscovered
      .filter((candidate) => boundedMints.has(candidate.mintAddress))
      .map((candidate) => candidate.mintAddress)).size;

    let dexPools: NormalizedPool[] = [];
    let dexObservations: NormalizedObservation[] = [];
    if (runDex && dex.enabled && boundedMints.size > 0) {
      metrics.providersUsed.push('dexscreener');
      try {
        const response = await dex.getPoolsForMints([...boundedMints]);
        dexPools = response.pools;
        dexObservations = response.observations.map((observation) => markStale(observation, response.stale));
        for (const message of response.errors) {
          appendError(metrics, 'dexscreener', new Error(message));
        }
        if (response.errors.length > 0) {
          await repository.setProviderHealth({
            provider: 'dexscreener',
            enabled: true,
            status: 'degraded',
            errorCode: 'PARTIAL_PAIR_LOOKUP_FAILURE',
          });
        }
      } catch (error) {
        await recordProviderError('dexscreener', error);
      }
    }

    const poolCandidates = [
      ...discoveredPools,
      ...dexPools,
    ];
    const poolTokenCandidates = [
      ...addPoolTokensAsCandidates(discoveredPools, 'geckoterminal', new Date().toISOString()),
      ...addPoolTokensAsCandidates(dexPools, 'dexscreener', new Date().toISOString()),
    ];
    const allCandidates = dedupeCandidates([...boundedCandidates, ...poolTokenCandidates]);
    const allMints = new Set(allCandidates.map((candidate) => candidate.mintAddress));
    // Keep discoveries bounded even when a provider returns a large pool list.
    const allowedMints = new Set([...allMints].slice(0, config.maxCandidatesPerRun));
    const finalCandidates = allCandidates.filter((candidate) => allowedMints.has(candidate.mintAddress));
    const poolsByAddress = new Map<string, NormalizedPool>();
    for (const pool of poolCandidates) {
      if (!allowedMints.has(pool.baseMint) && !allowedMints.has(pool.quoteMint)) continue;
      const previous = poolsByAddress.get(pool.address);
      if (!previous || (pool.liquidityUsd ?? -1) > (previous.liquidityUsd ?? -1)) {
        poolsByAddress.set(pool.address, pool);
      }
    }
    const pools = [...poolsByAddress.values()]
      .sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1) || a.address.localeCompare(b.address))
      .slice(0, Math.max(config.maxPoolsPerRun * 3, config.maxCandidatesPerRun));
    if (runDiscovery && finalCandidates.length > 0) {
      await repository.upsertCandidates(finalCandidates, new Date().toISOString());
    }
    if (pools.length > 0) await repository.upsertPools(pools, new Date().toISOString());
    const links = pools.flatMap((pool) => [pool.baseMint, pool.quoteMint]
      .filter((mintAddress) => allowedMints.has(mintAddress))
      .map((mintAddress) => ({ mintAddress, poolAddress: pool.address })));
    if (links.length > 0) await repository.linkTokenPools(links, new Date().toISOString());

    const observationKeys = new Set<string>();
    const observations = [
      ...dexObservations,
      ...discoveryObservations,
    ].filter((observation) => {
      if (!allowedMints.has(observation.mintAddress)) return false;
      const key = observation.mintAddress + ':' + observation.provider + ':' +
        (observation.poolAddress ?? 'none') + ':' + observation.fetchedAt;
      if (observationKeys.has(key)) return false;
      observationKeys.add(key);
      return true;
    });

    // Compare new provider pools with the previously selected pool. A stage only
    // sees its own feed; using that feed alone would cause DEX/Gecko primary-pool
    // oscillation and could discard a better pool discovered by the other provider.
    const persistedPrimaryData = await Promise.all(
      [...allowedMints].map((mintAddress) => repository.primaryPoolDataForMint(mintAddress)),
    );
    const persistedPrimaryPools = persistedPrimaryData.flatMap((item) => item ? [item.pool] : []);
    const selectionPoolMap = new Map<string, NormalizedPool>();
    for (const pool of persistedPrimaryPools) selectionPoolMap.set(pool.address, pool);
    for (const pool of pools) {
      const stored = selectionPoolMap.get(pool.address);
      selectionPoolMap.set(pool.address, {
        ...stored,
        ...pool,
        // Current non-null metrics win. If a feed omits an optional metric,
        // reuse the still-fresh stored value; stale stored observations were
        // marked stale before they reach this selection set.
        liquidityUsd: pool.liquidityUsd ?? stored?.liquidityUsd ?? null,
        marketCapUsd: pool.marketCapUsd ?? stored?.marketCapUsd ?? null,
        fdvUsd: pool.fdvUsd ?? stored?.fdvUsd ?? null,
      });
    }
    const selectionPools = [...selectionPoolMap.values()];

    const selectionObservationMap = new Map<string, NormalizedObservation>();
    for (const observation of [
      ...persistedPrimaryData.flatMap((item) => item?.observations ?? []),
      ...observations,
    ]) {
      const key = observation.mintAddress + ':' + observation.provider + ':' + (observation.poolAddress ?? 'none');
      const current = selectionObservationMap.get(key);
      if (!current || Date.parse(observation.fetchedAt) >= Date.parse(current.fetchedAt)) {
        selectionObservationMap.set(key, observation);
      }
    }
    const selectionObservations = [...selectionObservationMap.values()];

    const primary = selectPrimaryPools(
      [...allowedMints],
      selectionPools,
      config.minPrimaryPoolLiquidityUsd,
      selectionObservations,
    );
    for (const [mintAddress, selected] of primary) {
      await repository.setPrimaryPool(mintAddress, selected.poolAddress, selected.reason);
    }
    metrics.poolsDiscovered = pools.length;

    const observationIds = await repository.insertObservations(observations);
    metrics.observationsSaved += observations.length;

    let jupiterObservations: NormalizedObservation[] = [];
    if (runJupiter && jupiter.enabled && allowedMints.size > 0) {
      metrics.providersUsed.push('jupiter');
      try {
        const result = await jupiter.getPrices([...allowedMints].slice(0, 50));
        jupiterObservations = result.observations;
        const ids = await repository.insertObservations(jupiterObservations);
        for (const [key, id] of ids) observationIds.set(key, id);
        metrics.observationsSaved += jupiterObservations.length;
      } catch (error) {
        await recordProviderError('jupiter', error);
      }
    }

    const primaryObservation = new Map<string, NormalizedObservation & { id?: number }>();
    for (const observation of observations) {
      if (observation.provider !== 'dexscreener' || observation.priceUsd === null) continue;
      const selected = primary.get(observation.mintAddress);
      if (selected && observation.poolAddress === selected.poolAddress) {
        primaryObservation.set(observation.mintAddress, observation);
      }
    }

    if (runJupiter && stage === 'jupiter_crosscheck' && primaryObservation.size === 0) {
      const existingDex = await Promise.all([...allowedMints].map(async (mintAddress) => {
        const primaryPool = await repository.primaryPoolForMint(mintAddress);
        return {
          observation: primaryPool
            ? await repository.latestObservation(mintAddress, 'dexscreener', primaryPool.poolAddress)
            : null,
          primaryPool,
        };
      }));
      for (const item of existingDex) {
        if (
          item.observation?.priceUsd !== null &&
          item.observation?.priceUsd !== undefined &&
          item.observation.poolAddress !== null &&
          item.primaryPool?.poolAddress === item.observation.poolAddress
        ) {
          primaryObservation.set(item.observation.mintAddress, item.observation);
        }
      }
    }

    const jupiterByMint = new Map(jupiterObservations.map((observation) => [observation.mintAddress, observation]));
    for (const [mintAddress, dexObservation] of primaryObservation) {
      const jupiterObservation = jupiterByMint.get(mintAddress);
      if (jupiterObservation?.priceUsd == null || dexObservation.priceUsd == null) continue;
      const timeDifference = Math.abs(Date.parse(jupiterObservation.fetchedAt) - Date.parse(dexObservation.fetchedAt));
      if (!Number.isFinite(timeDifference) || timeDifference > 90_000) continue;
      const conflict = comparePrices(dexObservation.priceUsd, jupiterObservation.priceUsd, config.priceConflictThresholdPercent);
      if (!conflict?.conflicted) continue;

      const flags = [...new Set([...dexObservation.qualityFlags, 'PRICE_CONFLICT'])];
      const dexId = ('id' in dexObservation ? dexObservation.id : undefined)
        ?? observationIds.get(`${mintAddress}:dexscreener:${dexObservation.poolAddress ?? 'none'}`)
        ?? null;
      const jupiterId = observationIds.get(`${mintAddress}:jupiter:none`) ?? null;
      dexObservation.qualityStatus = 'conflicted';
      dexObservation.qualityFlags = flags;
      jupiterObservation.qualityStatus = 'conflicted';
      jupiterObservation.qualityFlags = [...new Set([...jupiterObservation.qualityFlags, 'PRICE_CONFLICT'])];
      if (dexId !== null) await repository.updateObservationQuality(dexId, 'conflicted', flags);
      if (jupiterId !== null) await repository.updateObservationQuality(
        jupiterId,
        'conflicted',
        jupiterObservation.qualityFlags,
      );
      await repository.insertDiscrepancy({
        mintAddress,
        providerA: 'dexscreener',
        providerB: 'jupiter',
        priceA: dexObservation.priceUsd,
        priceB: jupiterObservation.priceUsd,
        differencePercent: conflict.differencePercent,
        observationAId: dexId,
        observationBId: jupiterId,
        observedAt: new Date().toISOString(),
        thresholdPercent: config.priceConflictThresholdPercent,
      });
    }

    if (runGecko && gecko.enabled && pools.length > 0) {
      metrics.providersUsed.push('geckoterminal');
      try {
        const selectedPools = await repository.primaryPools(config.maxPoolsPerRun);
        for (const selected of selectedPools) {
          try {
            const result = await gecko.getOhlcv({
              poolAddress: selected.poolAddress,
              mintAddress: selected.mintAddress,
              timeframe: 'minute_5',
              limit: 100,
              tokenSide: selected.tokenSide,
            });
            if (!result) continue;
            const saved = await repository.insertCandles(result.candles);
            metrics.candlesSaved += saved;
          } catch (error) {
            await recordProviderError('geckoterminal', error);
          }
        }
      } catch (error) {
        await recordProviderError('geckoterminal', error);
      }
    }

    if (runHelius && helius.enabled && config.maxHeliusValidationsPerRun > 0) {
      metrics.providersUsed.push('helius');
      const mintAddresses = await repository.tokensForHeliusValidation(
        config.maxHeliusValidationsPerRun,
        config.providers.helius.validationTtlSeconds,
      );
      for (const mintAddress of mintAddresses) {
        const validation = await helius.validateMint(mintAddress);
        await repository.updateTokenValidation({
          mintAddress,
          tokenProgram: validation.tokenProgram,
          decimals: validation.decimals,
          status: validation.status,
          validatedAt: validation.checkedAt,
          metadata: {
            exists: validation.exists,
            supplyRaw: validation.supplyRaw,
            mintAuthority: validation.mintAuthority,
            freezeAuthority: validation.freezeAuthority,
            reason: validation.reason,
          },
        });
        await repository.recordTokenProviderStatus(
          mintAddress,
          'helius',
          validation.status === 'valid' ? 'available' : validation.status === 'invalid' ? 'unavailable' : 'error',
          validation.reason,
          validation.checkedAt,
        );
        if (validation.status === 'valid') {
          await repository.updateTokenDecimals(mintAddress, validation.decimals);
        } else if (validation.status === 'unavailable') {
          appendError(metrics, 'helius', new Error(validation.reason ?? 'HELIUS_VALIDATION_UNAVAILABLE'));
        }
      }
    }

    if (stage === 'full' || stage === 'jupiter_crosscheck') {
    const existingProviderObservations = stage === 'jupiter_crosscheck'
      ? await Promise.all([...allowedMints].map(async (mintAddress) => {
          const primaryPool = await repository.primaryPoolForMint(mintAddress);
          const [dex, gecko] = primaryPool
            ? await Promise.all([
                repository.latestObservation(mintAddress, 'dexscreener', primaryPool.poolAddress),
                repository.latestObservation(mintAddress, 'geckoterminal', primaryPool.poolAddress),
              ])
            : [null, null];
          return { mintAddress, primaryPool, dex, gecko };
        }))
      : [];
    const existingByMint = new Map(existingProviderObservations.map((item) => [item.mintAddress, item]));

    const snapshotCandidates = new Map<string, DiscoveryCandidate>();
    for (const candidate of finalCandidates) {
      if (!snapshotCandidates.has(candidate.mintAddress)) snapshotCandidates.set(candidate.mintAddress, candidate);
    }
    for (const candidate of snapshotCandidates.values()) {
      const mintAddress = candidate.mintAddress;
      const selectedPool = primary.get(mintAddress);
      const pool = selectedPool ? selectionPools.find((item) => item.address === selectedPool.poolAddress) ?? null : null;
      const existing = existingByMint.get(mintAddress);
      const persistentPool = stage === 'jupiter_crosscheck'
        ? existing?.primaryPool ?? null
        : null;
      const snapshotPoolAddress = selectedPool?.poolAddress ?? persistentPool?.poolAddress ?? null;
      const dexObservation = selectedPool
        ? observations.find((item) => item.provider === 'dexscreener' && item.mintAddress === mintAddress && item.poolAddress === selectedPool.poolAddress)
        : existing?.dex ?? undefined;
      const geckoObservation = (snapshotPoolAddress
        ? observations.find((item) => item.provider === 'geckoterminal' && item.mintAddress === mintAddress && item.poolAddress === snapshotPoolAddress)
        : undefined) ?? existing?.gecko ?? undefined;
      const jupObservation = jupiterByMint.get(mintAddress);
      const sourceCandidates = [dexObservation, geckoObservation, jupObservation]
        .filter((item): item is NormalizedObservation =>
          item !== null &&
          item !== undefined &&
          item.priceUsd !== null &&
          Number.isFinite(item.priceUsd) &&
          item.priceUsd > 0 &&
          item.qualityStatus !== 'invalid' &&
          item.qualityStatus !== 'unavailable'
        )
        .sort((a, b) => {
          const difference = Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt);
          return Number.isFinite(difference) && difference !== 0
            ? difference
            : a.provider.localeCompare(b.provider);
        });
      const chosen = sourceCandidates[0];
      const conflictFlags = [
        ...(dexObservation?.qualityFlags ?? []),
        ...(geckoObservation?.qualityFlags ?? []),
        ...(jupObservation?.qualityFlags ?? []),
      ];
      const hasConflict = conflictFlags.includes('PRICE_CONFLICT');
      const chosenFresh = chosen ? isTimestampFresh(chosen.fetchedAt, Date.now(), 180) : false;
      const flags = [...new Set([
        ...conflictFlags,
        ...(!chosen ? ['PRICE_UNAVAILABLE'] : []),
        ...(chosen && !chosenFresh ? ['PRICE_STALE'] : []),
        ...(!(pool || persistentPool) ? ['PRIMARY_POOL_UNAVAILABLE'] : []),
      ])];
      const qualityStatus = hasConflict
        ? 'conflicted'
        : chosen && !chosenFresh
          ? 'stale'
          : chosen?.priceUsd !== null && chosen !== undefined && (pool || persistentPool)
            ? (chosen.liquidityUsd === null ? 'partial' : 'valid')
            : 'partial';
      const onChainValidation = await repository.tokenOnChainValidation(mintAddress);

      const snapshot = {
        chainId: 'solana' as const,
        token: {
          mintAddress,
          name: candidate.name,
          symbol: candidate.symbol,
          decimals: onChainValidation.decimals,
          tokenProgram: onChainValidation.tokenProgram,
        },
        pool: pool || persistentPool ? {
          address: pool?.address ?? selectedPool?.poolAddress ?? persistentPool?.poolAddress ?? '',
          dexId: pool?.dexId ?? persistentPool?.dexId ?? null,
          baseMint: pool?.baseMint ?? persistentPool?.baseMint ?? mintAddress,
          quoteMint: pool?.quoteMint ?? persistentPool?.quoteMint ?? mintAddress,
          isPrimary: true,
          primaryReason: selectedPool?.reason ?? persistentPool?.primaryReason ?? null,
          createdAt: pool?.createdAt ?? persistentPool?.createdAt ?? null,
        } : null,
        market: {
          priceUsd: chosen?.priceUsd ?? null,
          priceUsdRaw: chosen?.priceUsdRaw ?? null,
          liquidityUsd: chosen?.liquidityUsd ?? null,
          marketCapUsd: chosen?.marketCapUsd ?? null,
          fdvUsd: chosen?.fdvUsd ?? null,
          volume: chosen?.volume ?? { m5: null, h1: null, h6: null, h24: null },
          transactions: chosen?.transactions ?? { buysM5: null, sellsM5: null, buysH1: null, sellsH1: null, buysH24: null, sellsH24: null },
          priceChanges: chosen?.priceChanges ?? { m5: null, h1: null, h6: null, h24: null },
        },
        provenance: {
          provider: chosen?.provider ?? 'dexscreener',
          providerPoolId: chosen?.poolAddress ?? null,
          sourceTimestamp: chosen?.sourceTimestamp ?? null,
          fetchedAt: chosen?.fetchedAt ?? new Date().toISOString(),
          blockId: chosen?.blockId ?? null,
        },
        quality: {
          status: qualityStatus as 'valid' | 'partial' | 'stale' | 'conflicted' | 'invalid' | 'unavailable',
          flags,
          dataAgeSeconds: chosen ? Math.max(0, (Date.now() - Date.parse(chosen.fetchedAt)) / 1000) : null,
        },
      };
      const sourceObservations = [dexObservation, geckoObservation, jupObservation]
        .filter((item): item is NormalizedObservation => item !== null && item !== undefined)
        .map((item) => ({
          provider: item.provider,
          poolAddress: item.poolAddress,
          priceUsd: item.priceUsd,
          priceUsdRaw: item.priceUsdRaw,
          liquidityUsd: item.liquidityUsd,
          marketCapUsd: item.marketCapUsd,
          fdvUsd: item.fdvUsd,
          volume: item.volume,
          transactions: item.transactions,
          priceChanges: item.priceChanges,
          blockId: item.blockId,
          sourceTimestamp: item.sourceTimestamp,
          fetchedAt: item.fetchedAt,
          qualityStatus: item.qualityStatus,
          qualityFlags: item.qualityFlags,
        }));
      const snapshotId = `${runId}:${mintAddress}`;
      const capturedAt = new Date().toISOString();
      await repository.insertSnapshot({
        id: snapshotId,
        ingestionRunId: runId,
        mintAddress,
        poolAddress: pool?.address ?? persistentPool?.poolAddress ?? null,
        capturedAt: new Date().toISOString(),
        market: { token: snapshot.token, pool: snapshot.pool, market: snapshot.market },
        provenance: snapshot.provenance,
        sourceObservations,
        onChainValidation,
        qualityStatus: snapshot.quality.status,
        qualityFlags: snapshot.quality.flags,
      });
      const agentSignals = runAgentStrategies({
        snapshotId, mintAddress, capturedAt, token: snapshot.token, pool: snapshot.pool,
        market: {
          priceUsd: snapshot.market.priceUsd,
          liquidityUsd: snapshot.market.liquidityUsd,
          marketCapUsd: snapshot.market.marketCapUsd,
          fdvUsd: snapshot.market.fdvUsd,
          volume: {
            m5: snapshot.market.volume.m5 ?? null,
            h1: snapshot.market.volume.h1 ?? null,
            h6: snapshot.market.volume.h6 ?? null,
            h24: snapshot.market.volume.h24 ?? null,
          },
          transactions: {
            buysM5: snapshot.market.transactions.buysM5 ?? null,
            sellsM5: snapshot.market.transactions.sellsM5 ?? null,
            buysH1: snapshot.market.transactions.buysH1 ?? null,
            sellsH1: snapshot.market.transactions.sellsH1 ?? null,
            buysH24: snapshot.market.transactions.buysH24 ?? null,
            sellsH24: snapshot.market.transactions.sellsH24 ?? null,
          },
          priceChanges: {
            m5: snapshot.market.priceChanges.m5 ?? null,
            h1: snapshot.market.priceChanges.h1 ?? null,
            h6: snapshot.market.priceChanges.h6 ?? null,
            h24: snapshot.market.priceChanges.h24 ?? null,
          },
        },
        sourceObservations,
        qualityStatus: snapshot.quality.status, qualityFlags: snapshot.quality.flags,
      });
      await new AgentSignalRepository(env.DB).save(agentSignals);
    }
    }

    metrics.providersUsed = [...new Set(metrics.providersUsed)];
    const status = metrics.errorsCount === 0
      ? 'completed'
      : metrics.providersUsed.length > 0 && metrics.observationsSaved > 0
        ? 'partial'
        : 'failed';
    await repository.finishRun({
      id: runId,
      completedAt: new Date().toISOString(),
      status,
      metrics,
    });
    return { runId, status, metrics };
  } catch (error) {
    appendError(metrics, 'system', error);
    if (runStarted) {
      await repository.finishRun({
        id: runId,
        completedAt: new Date().toISOString(),
        status: 'failed',
        metrics,
      }).catch(() => undefined);
    }
    throw error;
  } finally {
    await repository.releaseLock(lockKey, lockOwner).catch(() => undefined);
  }
};

