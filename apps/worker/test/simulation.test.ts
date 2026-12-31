import { describe, expect, it } from 'vitest';
import { createSimulatedMarket } from '../src/modules/market-data/simulation.js';

describe('simulated market provider', () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);

  it('is deterministic for the same scenario, seed and clock', () => {
    const input = { scenario: 'volatile' as const, seed: 123, points: 24, now };
    expect(createSimulatedMarket(input)).toEqual(createSimulatedMarket(input));
  });

  it('produces valid OHLC candles and the requested history length', () => {
    const result = createSimulatedMarket({ scenario: 'sideways', seed: 42, points: 36, now });
    expect(result.isSimulated).toBe(true);
    expect(result.assets).toHaveLength(3);
    for (const asset of result.assets) {
      expect(asset.candles).toHaveLength(36);
      for (const candle of asset.candles) {
        expect(candle.high).toBeGreaterThanOrEqual(Math.max(candle.open, candle.close));
        expect(candle.low).toBeLessThanOrEqual(Math.min(candle.open, candle.close));
        expect(candle.volume).toBeGreaterThan(0);
      }
    }
  });

  it('uses 30-minute candles so the default history spans 24 hours', () => {
    const result = createSimulatedMarket({ scenario: 'sideways', seed: 42, points: 48, now });
    expect(result.candleIntervalSeconds).toBe(1_800);
    expect(result.historyDurationSeconds).toBe(47 * 1_800);
    for (const asset of result.assets) {
      expect(asset.candles[1]!.timestamp - asset.candles[0]!.timestamp).toBe(1_800);
    }
  });

  it('calculates timeframe changes from their actual candle windows', () => {
    const result = createSimulatedMarket({ scenario: 'bull', seed: 19, points: 48, now });
    const asset = result.assets[0]!;
    const candles = asset.candles;
    const percent = (start: number, end: number) => ((end / start) - 1) * 100;
    expect(asset.priceChanges.h24).toBeCloseTo(percent(candles[0]!.open, candles[47]!.close), 8);
    expect(asset.priceChanges.h6).toBeCloseTo(percent(candles[36]!.open, candles[47]!.close), 8);
    expect(asset.priceChanges.h1).toBeCloseTo(percent(candles[46]!.open, candles[47]!.close), 8);
  });

  it('keeps bullish and bearish scenarios directionally coherent', () => {
    const bull = createSimulatedMarket({ scenario: 'bull', seed: 19, points: 48, now });
    const bear = createSimulatedMarket({ scenario: 'bear', seed: 19, points: 48, now });
    expect(bull.assets.every((asset) => asset.priceChanges.h24 > 0)).toBe(true);
    expect(bear.assets.every((asset) => asset.priceChanges.h24 < 0)).toBe(true);
  });
});
