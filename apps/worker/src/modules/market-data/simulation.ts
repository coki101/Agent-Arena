export type SimulationScenario = 'bull' | 'bear' | 'volatile' | 'sideways';

export interface SimulatedCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SimulatedAsset {
  mintAddress: string;
  poolAddress: string;
  name: string;
  symbol: string;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  volume: { m5: number; h1: number; h6: number; h24: number };
  transactions: { buysM5: number; sellsM5: number; buysH1: number; sellsH1: number; buysH24: number; sellsH24: number };
  priceChanges: { m5: number; h1: number; h6: number; h24: number };
  candles: SimulatedCandle[];
}

export interface SimulatedMarketResponse {
  source: 'agent-arena-simulator';
  isSimulated: true;
  disclaimer: string;
  scenario: SimulationScenario;
  seed: number;
  generatedAt: string;
  candleIntervalSeconds: number;
  historyDurationSeconds: number;
  assets: SimulatedAsset[];
}

const ASSETS = [
  { mintAddress: 'A'.repeat(32), poolAddress: 'B'.repeat(32), name: 'Simulation Alpha', symbol: 'SIMA', basePrice: 0.00042, liquidity: 125_000, marketCap: 4_200_000 },
  { mintAddress: 'C'.repeat(32), poolAddress: 'D'.repeat(32), name: 'Simulation Beta', symbol: 'SIMB', basePrice: 0.0185, liquidity: 82_000, marketCap: 18_500_000 },
  { mintAddress: 'E'.repeat(32), poolAddress: 'F'.repeat(32), name: 'Simulation Gamma', symbol: 'SIMG', basePrice: 0.0000082, liquidity: 31_000, marketCap: 820_000 },
] as const;

const scenarioDrift: Record<SimulationScenario, number> = {
  bull: 0.0028,
  bear: -0.0028,
  volatile: 0,
  sideways: 0.00005,
};

const scenarioVolatility: Record<SimulationScenario, number> = {
  bull: 0.006,
  bear: 0.006,
  volatile: 0.025,
  sideways: 0.0015,
};

const random = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
};

export const createSimulatedMarket = (input: {
  scenario: SimulationScenario;
  seed: number;
  points: number;
  now?: number;
}): SimulatedMarketResponse => {
  const now = input.now ?? Date.now();
  const generatedAt = new Date(now).toISOString();
  // 48 default candles represent a complete 24-hour history.
  const intervalSeconds = 1_800;
  const assets = ASSETS.map((asset, assetIndex): SimulatedAsset => {
    const next = random(input.seed + assetIndex * 7919);
    const volatility = scenarioVolatility[input.scenario];
    const drift = scenarioDrift[input.scenario] * (assetIndex === 1 ? 0.75 : 1);
    let close: number = asset.basePrice;
    const candles: SimulatedCandle[] = [];
    const end = Math.floor(now / 1000 / intervalSeconds) * intervalSeconds;

    for (let index = input.points - 1; index >= 0; index -= 1) {
      const open = close;
      const shockScale = input.scenario === 'volatile' ? 1 : 0.35;
      const shock = (next() - 0.5) * 2 * volatility * shockScale;
      close = Math.max(open * 0.05, open * (1 + drift + shock));
      const high = Math.max(open, close) * (1 + next() * volatility * 0.35);
      const low = Math.min(open, close) * (1 - next() * volatility * 0.35);
      candles.push({
        timestamp: end - index * intervalSeconds,
        open: Number(open.toPrecision(10)),
        high: Number(high.toPrecision(10)),
        low: Number(low.toPrecision(10)),
        close: Number(close.toPrecision(10)),
        volume: Math.round(asset.liquidity * (0.001 + next() * 0.008)),
      });
    }

    const last = candles[candles.length - 1]?.close ?? asset.basePrice;
    const changeOver = (count: number): number => {
      const startIndex = Math.max(0, candles.length - count);
      const start = candles[startIndex]?.open ?? last;
      return start > 0 ? ((last - start) / start) * 100 : 0;
    };
    const activity = Math.round(asset.liquidity / 180);
    const buyBias = input.scenario === 'bull' ? 0.64 : input.scenario === 'bear' ? 0.36 : 0.5;

    return {
      mintAddress: asset.mintAddress,
      poolAddress: asset.poolAddress,
      name: asset.name,
      symbol: asset.symbol,
      priceUsd: last,
      liquidityUsd: asset.liquidity,
      marketCapUsd: asset.marketCap,
      volume: {
        m5: activity * 0.04,
        h1: activity * 0.45,
        h6: activity * 2.2,
        h24: activity * 8.5,
      },
      transactions: {
        buysM5: Math.round(12 * buyBias),
        sellsM5: Math.round(12 * (1 - buyBias)),
        buysH1: Math.round(110 * buyBias),
        sellsH1: Math.round(110 * (1 - buyBias)),
        buysH24: Math.round(820 * buyBias),
        sellsH24: Math.round(820 * (1 - buyBias)),
      },
      priceChanges: { m5: changeOver(1), h1: changeOver(2), h6: changeOver(12), h24: changeOver(48) },
      candles,
    };
  });

  return {
    source: 'agent-arena-simulator',
    isSimulated: true,
    disclaimer: 'Synthetic market data for product development and agent testing only. Not live Solana market data and not evidence of trading performance.',
    scenario: input.scenario,
    seed: input.seed,
    generatedAt,
    candleIntervalSeconds: intervalSeconds,
    historyDurationSeconds: Math.max(0, input.points - 1) * intervalSeconds,
    assets,
  };
};
