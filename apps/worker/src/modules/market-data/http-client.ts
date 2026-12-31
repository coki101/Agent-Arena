import type { MarketDataProvider } from '@agent-arena/shared';
import type { ProviderBudget } from './config.js';
import type { MarketDataRepository } from './repository.js';

export interface ProviderRequestOptions {
  provider: MarketDataProvider;
  endpoint: string;
  url: string;
  cacheKey?: string;
  cacheTtlSeconds?: number;
  budget: ProviderBudget;
  globalBudget?: ProviderBudget;
  timeoutMs: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'POST';
  body?: unknown;
  maxAttempts?: number;
}

export interface ProviderHttpResult<T> {
  data: T;
  fetchedAt: string;
  cacheHit: boolean;
  stale: boolean;
  statusCode: number | null;
}

export class ProviderHttpError extends Error {
  constructor(
    public readonly provider: MarketDataProvider,
    public readonly code: string,
    message: string,
    public readonly statusCode: number | null = null,
    public readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = 'ProviderHttpError';
  }
}

const retryAfterMilliseconds = (value: string | null): number | null => {
  if (!value) return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return numeric * 1000;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : null;
};

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const jsonHeaders = (headers?: Record<string, string>): Headers => {
  const result = new Headers(headers);
  if (!result.has('Accept')) result.set('Accept', 'application/json');
  if (!result.has('User-Agent')) result.set('User-Agent', 'AgentArena/0.1 (+https://github.com/coki101/Agent-Arena)');
  return result;
};

export const requestProviderJson = async <T>(
  repository: MarketDataRepository,
  options: ProviderRequestOptions,
  fetcher: typeof fetch = fetch,
): Promise<ProviderHttpResult<T>> => {
  const now = Date.now();
  const cached = options.cacheKey ? await repository.getCache(options.cacheKey) : null;
  if (cached?.fresh) {
    return {
      data: cached.payload as T,
      fetchedAt: cached.fetchedAt,
      cacheHit: true,
      stale: false,
      statusCode: cached.statusCode,
    };
  }

  const health = await repository.getProviderHealth(options.provider);
  const cooldown = health?.cooldown_until ? Date.parse(health.cooldown_until) : 0;
  if (cooldown > now) {
    if (cached) {
      return { data: cached.payload as T, fetchedAt: cached.fetchedAt, cacheHit: true, stale: true, statusCode: cached.statusCode };
    }
    throw new ProviderHttpError(options.provider, 'COOLDOWN_ACTIVE', 'Provider cooldown is active.');
  }

  const attempts = Math.max(1, Math.min(2, options.maxAttempts ?? 2));
  let lastError: ProviderHttpError | null = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const globalAllowed = options.globalBudget
      ? await repository.consumeBudget({
          provider: options.provider,
          endpoint: '__global__',
          bucketSeconds: options.globalBudget.bucketSeconds,
          maxRequests: options.globalBudget.maxRequests,
        })
      : true;
    const endpointAllowed = globalAllowed
      ? await repository.consumeBudget({
          provider: options.provider,
          endpoint: options.endpoint,
          bucketSeconds: options.budget.bucketSeconds,
          maxRequests: options.budget.maxRequests,
        })
      : false;

    if (!globalAllowed || !endpointAllowed) {
      await repository.setProviderHealth({
        provider: options.provider,
        enabled: true,
        status: 'rate_limited',
        errorCode: 'LOCAL_BUDGET_EXHAUSTED',
      });
      if (cached) {
        return { data: cached.payload as T, fetchedAt: cached.fetchedAt, cacheHit: true, stale: true, statusCode: cached.statusCode };
      }
      throw new ProviderHttpError(options.provider, 'LOCAL_BUDGET_EXHAUSTED', 'The persisted provider request budget is exhausted.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await fetcher(options.url, {
        method: options.method ?? 'GET',
        headers: jsonHeaders(options.headers),
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      if (response.status === 429) {
        const retryAfter = retryAfterMilliseconds(response.headers.get('Retry-After'));
        const cooldownUntil = new Date(Date.now() + Math.max(retryAfter ?? 60_000, 30_000)).toISOString();
        await repository.incrementUsageError(options.provider, options.endpoint, true);
        await repository.setProviderHealth({
          provider: options.provider,
          enabled: true,
          status: 'rate_limited',
          statusCode: 429,
          errorCode: 'HTTP_429',
          cooldownUntil,
        });
        lastError = new ProviderHttpError(
          options.provider,
          'HTTP_429',
          'Provider rate limit reached.',
          429,
          retryAfter,
        );
        break;
      }

      if (response.status >= 500 && attempt < attempts - 1) {
        await repository.incrementUsageError(options.provider, options.endpoint);
        const backoffMs = 200 * (2 ** attempt) + Math.floor(Math.random() * 150);
        await delay(backoffMs);
        continue;
      }

      if (!response.ok) {
        await repository.incrementUsageError(options.provider, options.endpoint);
        lastError = new ProviderHttpError(
          options.provider,
          `HTTP_${response.status}`,
          `Provider returned HTTP ${response.status}.`,
          response.status,
        );
        break;
      }

      let payload: T;
      try {
        payload = await response.json() as T;
      } catch {
        await repository.incrementUsageError(options.provider, options.endpoint);
        lastError = new ProviderHttpError(options.provider, 'INVALID_JSON', 'Provider returned invalid JSON.', response.status);
        break;
      }

      const fetchedAt = new Date().toISOString();
      await repository.setProviderHealth({
        provider: options.provider,
        enabled: true,
        status: 'healthy',
        statusCode: response.status,
        success: true,
      });
      if (options.cacheKey && options.cacheTtlSeconds && options.cacheTtlSeconds > 0) {
        await repository.setCache({
          cacheKey: options.cacheKey,
          provider: options.provider,
          payload,
          fetchedAt,
          expiresAt: new Date(Date.now() + options.cacheTtlSeconds * 1000).toISOString(),
          statusCode: response.status,
          etag: response.headers.get('ETag'),
          lastModified: response.headers.get('Last-Modified'),
        });
      }
      return { data: payload, fetchedAt, cacheHit: false, stale: false, statusCode: response.status };
    } catch (error) {
      if (error instanceof ProviderHttpError) {
        lastError = error;
      } else {
        const aborted = error instanceof Error && error.name === 'AbortError';
        await repository.incrementUsageError(options.provider, options.endpoint);
        lastError = new ProviderHttpError(
          options.provider,
          aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
          aborted ? 'Provider request timed out.' : 'Provider request failed.',
        );
      }
      break;
    } finally {
      clearTimeout(timeout);
    }
  }

  if (lastError?.statusCode !== 429) {
    await repository.setProviderHealth({
      provider: options.provider,
      enabled: true,
      status: 'degraded',
      statusCode: lastError?.statusCode ?? null,
      errorCode: lastError?.code ?? 'UNKNOWN_ERROR',
    });
  }

  if (cached) {
    return {
      data: cached.payload as T,
      fetchedAt: cached.fetchedAt,
      cacheHit: true,
      stale: true,
      statusCode: cached.statusCode,
    };
  }

  throw lastError ?? new ProviderHttpError(options.provider, 'REQUEST_FAILED', 'Provider request failed.');
};
