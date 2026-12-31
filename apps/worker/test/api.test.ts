import { describe, expect, it, vi } from 'vitest';
import { AGENT_CATALOG, systemStatusSchema } from '@agent-arena/shared';
import type { Agent, ApiSuccess, SystemStatus } from '@agent-arena/shared';
import { app } from '../src/index.js';

const createEnv = (databaseResult: { ok: number } | null = { ok: 1 }) => {
  const database = {
    prepare: vi.fn(() => ({
      first: vi.fn(async () => databaseResult),
    })),
  } as unknown as D1Database;

  return {
    DB: database,
    AI: undefined,
    APP_ENV: 'test',
    APP_VERSION: '0.1.0',
    ALLOWED_ORIGINS: 'http://localhost:5173',
  };
};

type HealthData = {
  status: 'healthy';
  application: 'agent-arena';
  timestampUtc: string;
  runtime: 'cloudflare-workers';
};

type DatabaseHealthData = {
  status: 'healthy';
  message: string;
};

type VersionData = {
  application: 'agent-arena';
  version: string;
  environment: string;
};

describe('Agent Arena API', () => {
  it('returns API health with UTC timestamp and runtime metadata', async () => {
    const response = await app.request('/api/health', {}, createEnv());
    const body = (await response.json()) as ApiSuccess<HealthData>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      data: { status: 'healthy', runtime: 'cloudflare-workers' },
      meta: { version: '0.1.0', environment: 'test' },
    });
    expect(new Date(body.data.timestampUtc).toISOString()).toBe(body.data.timestampUtc);
  });

  it('checks D1 with a prepared SELECT and reports success only on result', async () => {
    const env = createEnv();
    const response = await app.request('/api/health/database', {}, env);
    const body = (await response.json()) as ApiSuccess<DatabaseHealthData>;

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('healthy');
    expect(env.DB.prepare).toHaveBeenCalledWith('SELECT 1 AS ok');
  });

  it('returns 503 when D1 does not return the expected result', async () => {
    const response = await app.request('/api/health/database', {}, createEnv(null));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      ok: false,
      error: { code: 'DATABASE_UNAVAILABLE' },
    });
  });

  it('returns system health and does not infer Workers AI availability', async () => {
    const response = await app.request('/api/system/status', {}, createEnv());
    const body = (await response.json()) as ApiSuccess<SystemStatus>;

    expect(response.status).toBe(200);
    expect(systemStatusSchema.parse(body.data).workersAI).toEqual({
      configured: false,
      inferenceChecked: false,
    });
  });

  it('returns the five configured agents without fabricated execution data', async () => {
    const response = await app.request('/api/agents', {}, createEnv());
    const body = (await response.json()) as ApiSuccess<Agent[]>;

    expect(response.status).toBe(200);
    expect(body.data).toHaveLength(5);
    expect(body.data.map((agent: { id: string }) => agent.id)).toEqual(
      AGENT_CATALOG.map((agent) => agent.id),
    );
    expect(body.data.every((agent: { status: string }) => agent.status === 'pending')).toBe(true);
  });

  it('returns application version', async () => {
    const response = await app.request('/api/version', {}, createEnv());
    const body = (await response.json()) as ApiSuccess<VersionData>;

    expect(response.status).toBe(200);
    expect(body.data).toEqual({
      application: 'agent-arena',
      version: '0.1.0',
      environment: 'test',
    });
  });

  it('uses a consistent JSON 404 response', async () => {
    const response = await app.request('/api/unknown', {}, createEnv());
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('does not grant CORS access to unlisted origins', async () => {
    const response = await app.request(
      '/api/health',
      { headers: { Origin: 'https://untrusted.example' } },
      createEnv(),
    );

    expect(response.headers.get('access-control-allow-origin')).not.toBe('https://untrusted.example');
  });
});


describe('Deterministic market simulation API', () => {
  it('returns explicitly labelled, repeatable synthetic scenarios without database or network access', async () => {
    const env = createEnv();
    const first = await app.request('/api/simulation/market?scenario=bull&seed=77&points=12', {}, env);
    const second = await app.request('/api/simulation/market?scenario=bull&seed=77&points=12', {}, env);
    const firstBody = await first.json() as ApiSuccess<{
      source: string; isSimulated: boolean; scenario: string; assets: Array<{ candles: unknown[]; priceUsd: number }>;
    }>;
    const secondBody = await second.json() as ApiSuccess<typeof firstBody.data>;

    expect(first.status).toBe(200);
    expect(firstBody.data.source).toBe('agent-arena-simulator');
    expect(firstBody.data.isSimulated).toBe(true);
    expect(firstBody.data.scenario).toBe('bull');
    expect(firstBody.data.assets).toHaveLength(3);
    expect(firstBody.data.assets[0]?.candles).toHaveLength(12);
    expect(firstBody.data.assets.map((asset) => asset.priceUsd)).toEqual(
      secondBody.data.assets.map((asset) => asset.priceUsd),
    );
    expect(env.DB.prepare).not.toHaveBeenCalled();
  });

  it('runs all five deterministic strategies against each synthetic asset', async () => {
    const env = createEnv();
    const response = await app.request('/api/simulation/agents?scenario=bear&seed=9&points=24', {}, env);
    const body = await response.json() as ApiSuccess<{
      source: string; isSimulated: boolean; signals: Array<{ agentId: string; action: string; qualityFlags: string[] }>;
    }>;
    expect(response.status).toBe(200);
    expect(body.data.isSimulated).toBe(true);
    expect(body.data.signals).toHaveLength(15);
    expect(new Set(body.data.signals.map((signal) => signal.agentId)).size).toBe(5);
    expect(body.data.signals.every((signal) => signal.qualityFlags.includes('SIMULATED_DATA'))).toBe(true);
    expect(env.DB.prepare).not.toHaveBeenCalled();
  });

  it('rejects invalid simulation parameters', async () => {
    const response = await app.request('/api/simulation/market?scenario=moon&points=1000', {}, createEnv());
    expect(response.status).toBe(400);
  });
});

describe('Market snapshot history API', () => {
  it('returns paginated snapshots using the documented response contract', async () => {
    const snapshotRow = {
      id: 'snapshot-001',
      pool_address: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
      captured_at: '2026-12-31T10:00:00.000Z',
      snapshot_schema_version: '1.0',
      market_json: JSON.stringify({ token: { mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCaZz8wY6rKjZn3HCzX' }, pool: null, market: { priceUsd: 0.001 } }),
      provenance_json: JSON.stringify({ provider: 'dexscreener', fetchedAt: '2026-12-31T09:59:59.000Z' }),
      source_observations_json: '[]',
      onchain_validation_json: null,
      quality_status: 'valid',
      quality_flags_json: '[]',
    };
    const database = {
      prepare: vi.fn((sql: string) => {
        const statement = {
          bind: vi.fn(() => statement),
          first: vi.fn(async () => sql.includes('COUNT(*)') ? { count: 1 } : { request_count: 1 }),
          all: vi.fn(async () => ({ results: [snapshotRow] })),
        };
        return statement;
      }),
    } as unknown as D1Database;
    const env = { ...createEnv(), DB: database };
    const response = await app.request(
      '/api/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCaZz8wY6rKjZn3HCzX/snapshots?limit=5&offset=0',
      {},
      env,
    );
    const body = await response.json() as ApiSuccess<{
      items: Array<{ id: string; schemaVersion: string; qualityStatus: string }>;
      pagination: { limit: number; offset: number; total: number; hasMore: boolean };
    }>;

    expect(response.status).toBe(200);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]).toMatchObject({
      id: 'snapshot-001',
      schemaVersion: '1.0',
      qualityStatus: 'valid',
    });
    expect(body.data.pagination).toEqual({ limit: 5, offset: 0, total: 1, hasMore: false });
  });
});
