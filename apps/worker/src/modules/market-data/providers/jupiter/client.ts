import { z } from 'zod';
import type { WorkerEnv } from '../../../../env.js';
import { getMarketDataConfig } from '../../config.js';
import { requestProviderJson } from '../../http-client.js';
import { MarketDataRepository } from '../../repository.js';
import type { NormalizedObservation } from '../../types.js';
import { isValidSolanaAddress } from '../../normalizers/numbers.js';
import { jupiterPriceResponseSchema } from './schemas.js';
import { jupiterOmittedToObservation, jupiterPriceToObservation } from '../../normalizers/jupiter.js';

export class JupiterPriceClient {
  private readonly config;
  constructor(private readonly env: WorkerEnv['Bindings'], private readonly repository: MarketDataRepository) {
    this.config = getMarketDataConfig(env).providers.jupiter;
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  async getPrices(mints: string[]): Promise<{
    observations: NormalizedObservation[];
    omitted: string[];
    fetchedAt: string;
    stale: boolean;
  }> {
    if (!this.config.enabled || mints.length === 0) {
      return { observations: [], omitted: [], fetchedAt: new Date().toISOString(), stale: false };
    }

    const uniqueMints = [...new Set(mints.filter(isValidSolanaAddress))];
    const observations: NormalizedObservation[] = [];
    const omitted: string[] = [];
    let lastFetchedAt = new Date().toISOString();
    let anyStale = false;

    for (let offset = 0; offset < uniqueMints.length; offset += 50) {
      const chunk = uniqueMints.slice(offset, offset + 50);
      const query = new URLSearchParams({ ids: chunk.join(',') });
      const response = await requestProviderJson<unknown>(this.repository, {
        provider: 'jupiter',
        endpoint: 'price-v3',
        url: `https://api.jup.ag/price/v3?${query.toString()}`,
        cacheKey: `jupiter:price:v3:${chunk.slice().sort().join(',')}`,
        cacheTtlSeconds: this.config.cacheTtlSeconds,
        budget: this.config.budget,
        globalBudget: this.config.budget,
        timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
        headers: this.config.apiKey ? { 'x-api-key': this.config.apiKey } : {},
        maxAttempts: 1,
      });
      const parsed = jupiterPriceResponseSchema.safeParse(response.data);
      if (!parsed.success) throw new Error('Jupiter Price V3 response did not match the expected schema.');

      lastFetchedAt = response.fetchedAt;
      anyStale = anyStale || response.stale;
      for (const mint of chunk) {
        const price = parsed.data[mint];
        if (!price) {
          omitted.push(mint);
          observations.push(jupiterOmittedToObservation(mint, response.fetchedAt));
          await this.repository.recordTokenProviderStatus(
            mint,
            'jupiter',
            'omitted',
            null, // Jupiter intentionally omits per-mint reasons.
            response.fetchedAt,
          );
          continue;
        }
        observations.push(jupiterPriceToObservation(mint, price, response.fetchedAt));
        await this.repository.recordTokenProviderStatus(mint, 'jupiter', 'available', null, response.fetchedAt);
      }

      // Keyless Jupiter is limited to 0.5 requests/second; do not race the next batch.
      if (offset + 50 < uniqueMints.length) {
        await new Promise((resolve) => setTimeout(resolve, this.config.apiKey ? 1_050 : 2_050));
      }
    }

    return { observations, omitted, fetchedAt: lastFetchedAt, stale: anyStale };
  }
}
