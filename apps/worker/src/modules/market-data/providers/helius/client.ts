import { z } from 'zod';
import type { WorkerEnv } from '../../../../env.js';
import { getMarketDataConfig } from '../../config.js';
import { requestProviderJson, ProviderHttpError } from '../../http-client.js';
import type { MarketDataRepository } from '../../repository.js';
import { isValidSolanaAddress, nonNegativeInteger } from '../../normalizers/numbers.js';

const rpcEnvelopeSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.union([z.number(), z.string()]).optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number().optional(), message: z.string() }).optional(),
}).passthrough();

const TOKEN_PROGRAMS = new Set([
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]);

export interface HeliusMintValidation {
  mintAddress: string;
  exists: boolean;
  valid: boolean;
  tokenProgram: string | null;
  decimals: number | null;
  supplyRaw: string | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  status: 'valid' | 'invalid' | 'unavailable';
  checkedAt: string;
  reason: string | null;
}

const rpcValue = (payload: unknown): Record<string, unknown> => {
  const envelope = rpcEnvelopeSchema.parse(payload);
  if (envelope.error) throw new Error(`Helius RPC ${envelope.error.code ?? 'error'}: ${envelope.error.message}`);
  const result = envelope.result;
  return result !== null && typeof result === 'object' ? result as Record<string, unknown> : {};
};

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export class HeliusRpcClient {
  private readonly config;
  constructor(private readonly env: WorkerEnv['Bindings'], private readonly repository: MarketDataRepository) {
    this.config = getMarketDataConfig(env).providers.helius;
  }

  get enabled(): boolean {
    return this.config.enabled && this.config.apiKey !== null;
  }

  async validateMint(mintAddress: string): Promise<HeliusMintValidation> {
    const checkedAt = new Date().toISOString();
    if (!this.enabled || !this.config.apiKey) {
      return {
        mintAddress, exists: false, valid: false, tokenProgram: null, decimals: null,
        supplyRaw: null, mintAuthority: null, freezeAuthority: null,
        status: 'unavailable', checkedAt, reason: 'HELIUS_API_KEY_NOT_CONFIGURED',
      };
    }
    if (!isValidSolanaAddress(mintAddress)) {
      return {
        mintAddress, exists: false, valid: false, tokenProgram: null, decimals: null,
        supplyRaw: null, mintAuthority: null, freezeAuthority: null,
        status: 'invalid', checkedAt, reason: 'INVALID_BASE58_MINT_ADDRESS',
      };
    }

    const url = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(this.config.apiKey)}`;
    const common = {
      provider: 'helius' as const,
      url,
      method: 'POST' as const,
      budget: this.config.budget,
      globalBudget: this.config.budget,
      timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
      headers: { 'Content-Type': 'application/json' },
      cacheTtlSeconds: this.config.validationTtlSeconds,
    };

    try {
      const account = await requestProviderJson<unknown>(this.repository, {
        ...common,
        endpoint: 'getAccountInfo',
        cacheKey: `helius:account-info:${mintAddress}:jsonParsed`,
        body: {
          jsonrpc: '2.0',
          id: 1,
          method: 'getAccountInfo',
          params: [mintAddress, { encoding: 'jsonParsed', commitment: 'confirmed' }],
        },
      });
      const accountResult = rpcValue(account.data);
      const value = accountResult.value;
      if (value === null || value === undefined) {
        return {
          mintAddress, exists: false, valid: false, tokenProgram: null, decimals: null,
          supplyRaw: null, mintAuthority: null, freezeAuthority: null,
          status: 'invalid', checkedAt: account.fetchedAt, reason: 'MINT_ACCOUNT_NOT_FOUND',
        };
      }

      const accountValue = object(value);
      const tokenProgram = typeof accountValue.owner === 'string' ? accountValue.owner : null;
      const data = object(accountValue.data);
      const parsed = object(data.parsed);
      const info = object(parsed.info);
      const accountType = parsed.type;
      if (!tokenProgram || !TOKEN_PROGRAMS.has(tokenProgram) || accountType !== 'mint') {
        return {
          mintAddress, exists: true, valid: false, tokenProgram, decimals: nonNegativeInteger(info.decimals),
          supplyRaw: typeof info.supply === 'string' ? info.supply : null,
          mintAuthority: typeof info.mintAuthority === 'string' ? info.mintAuthority : null,
          freezeAuthority: typeof info.freezeAuthority === 'string' ? info.freezeAuthority : null,
          status: 'invalid', checkedAt: account.fetchedAt, reason: 'ACCOUNT_IS_NOT_A_SUPPORTED_TOKEN_MINT',
        };
      }

      const supplyResponse = await requestProviderJson<unknown>(this.repository, {
        ...common,
        endpoint: 'getTokenSupply',
        cacheKey: `helius:token-supply:${mintAddress}`,
        body: {
          jsonrpc: '2.0',
          id: 2,
          method: 'getTokenSupply',
          params: [mintAddress, { commitment: 'confirmed' }],
        },
      });
      const supplyResult = rpcValue(supplyResponse.data);
      const supply = object(supplyResult.value);
      const decimals = nonNegativeInteger(supply.decimals) ?? nonNegativeInteger(info.decimals);
      const supplyRaw = typeof supply.amount === 'string'
        ? supply.amount
        : (typeof info.supply === 'string' ? info.supply : null);

      if (decimals === null || supplyRaw === null) {
        return {
          mintAddress, exists: true, valid: false, tokenProgram, decimals, supplyRaw,
          mintAuthority: typeof info.mintAuthority === 'string' ? info.mintAuthority : null,
          freezeAuthority: typeof info.freezeAuthority === 'string' ? info.freezeAuthority : null,
          status: 'unavailable', checkedAt: supplyResponse.fetchedAt, reason: 'MINT_SUPPLY_DATA_INCOMPLETE',
        };
      }

      return {
        mintAddress,
        exists: true,
        valid: true,
        tokenProgram,
        decimals,
        supplyRaw,
        mintAuthority: typeof info.mintAuthority === 'string' ? info.mintAuthority : null,
        freezeAuthority: typeof info.freezeAuthority === 'string' ? info.freezeAuthority : null,
        status: 'valid',
        checkedAt: supplyResponse.fetchedAt,
        reason: null,
      };
    } catch (error) {
      const reason = error instanceof ProviderHttpError ? error.code : 'HELIUS_RPC_ERROR';
      // The ingestion orchestrator persists the final provider-token status once.
      return {
        mintAddress, exists: false, valid: false, tokenProgram: null, decimals: null,
        supplyRaw: null, mintAuthority: null, freezeAuthority: null,
        status: 'unavailable', checkedAt, reason,
      };
    }
  }
}


describe('Helius validation status persistence', () => {
  it('leaves error-status persistence to the ingestion orchestrator', async () => {
    const repository = {
      getCache: vi.fn(async () => null),
      getProviderHealth: vi.fn(async () => null),
      consumeBudget: vi.fn(async () => true),
      incrementUsageError: vi.fn(async () => undefined),
      setProviderHealth: vi.fn(async () => undefined),
      recordTokenProviderStatus: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;
    const fetchMock = vi.fn(async () => new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const validation = await new HeliusRpcClient({
        DB: {} as D1Database,
        APP_ENV: 'test',
        APP_VERSION: '0.1.0',
        ALLOWED_ORIGINS: '',
        HELIUS_API_KEY: 'test-only-key',
      }, repository).validateMint(MINT);

      expect(validation.status).toBe('unavailable');
      expect(validation.reason).toBe('HTTP_429');
      expect(repository.recordTokenProviderStatus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
