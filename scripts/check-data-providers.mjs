import process from 'node:process';

const TIMEOUT_MS = Number(process.env.PROVIDER_TEST_TIMEOUT_MS ?? 10000);
const TEST_MINT = process.env.MARKET_DATA_TEST_MINT ?? 'So11111111111111111111111111111111111111112';
const results = [];

function logResult(provider, status, message) {
  results.push({ provider, status, message });
}

async function requestJson(url, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`Invalid JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      const retryAfter = response.headers.get('Retry-After');
      throw new Error(`HTTP ${response.status}${retryAfter ? `; Retry-After ${retryAfter}` : ''}`);
    }
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

async function runCheck(provider, callback) {
  try {
    const message = await callback();
    logResult(provider, 'PASS', message);
  } catch (error) {
    logResult(provider, 'FAIL', error instanceof Error ? error.message : 'Unknown provider error');
  }
}

async function main() {
  let dexMint = null;
  let geckoPool = null;

  await runCheck('DEX Screener discovery', async () => {
    const payload = await requestJson('https://api.dexscreener.com/token-profiles/latest/v1');
    const profiles = Array.isArray(payload) ? payload : [payload];
    const solana = profiles.find((item) =>
      item?.chainId === 'solana' &&
      typeof item?.tokenAddress === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.tokenAddress),
    );
    if (!solana) throw new Error('Endpoint responded, but no valid Solana profile was present in the returned page.');
    dexMint = solana.tokenAddress;
    return 'Profile feed reachable; a valid Solana mint was returned.';
  });

  await runCheck('DEX Screener pair lookup', async () => {
    const mint = dexMint ?? TEST_MINT;
    const payload = await requestJson(
      `https://api.dexscreener.com/tokens/v1/solana/${encodeURIComponent(mint)}`,
    );
    if (!Array.isArray(payload)) throw new Error('Expected the token-pairs endpoint to return an array.');
    return `Pair endpoint reachable; ${payload.length} pair(s) returned for the sampled mint.`;
  });

  await runCheck('GeckoTerminal new pools', async () => {
    const payload = await requestJson(
      'https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1&include=base_token%2Cquote_token%2Cdex',
      { headers: { Accept: 'application/json;version=20230203' } },
    );
    if (!Array.isArray(payload?.data)) throw new Error('Expected a data array in the new-pools response.');
    const resource = payload.data.find((item) =>
      typeof item?.attributes?.address === 'string' &&
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.attributes.address),
    );
    if (resource) geckoPool = resource.attributes.address;
    return `New-pools endpoint reachable; ${payload.data.length} pool(s) returned on page 1.`;
  });

  await runCheck('GeckoTerminal OHLCV', async () => {
    if (!geckoPool) {
      logResult('GeckoTerminal OHLCV', 'SKIP', 'No valid pool address was returned by new_pools.');
      return null;
    }
    const query = new URLSearchParams({
      aggregate: '5',
      limit: '10',
      currency: 'usd',
      token: 'base',
      include_empty_intervals: 'false',
    });
    const payload = await requestJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(geckoPool)}/ohlcv/minute?${query}`,
      { headers: { Accept: 'application/json;version=20230203' } },
    );
    const rows = payload?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(rows)) throw new Error('OHLCV response did not contain ohlcv_list.');
    return `OHLCV endpoint reachable; ${rows.length} observed candle(s) returned.`;
  });

  await runCheck('Jupiter Price V3', async () => {
    const query = new URLSearchParams({ ids: TEST_MINT });
    const headers = {};
    if (process.env.JUPITER_API_KEY) headers['x-api-key'] = process.env.JUPITER_API_KEY;
    const payload = await requestJson(`https://api.jup.ag/price/v3?${query}`, { headers });
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Expected a mint-keyed price object.');
    }
    const price = payload[TEST_MINT];
    return price
      ? `Price endpoint reachable; usdPrice=${price.usdPrice}, blockId=${price.blockId ?? 'not returned'}.`
      : 'Endpoint reachable; sampled mint was omitted by provider reliability filters (not interpreted as zero).';
  });

  if (!process.env.HELIUS_API_KEY) {
    logResult('Helius RPC', 'SKIP', 'HELIUS_API_KEY is not configured; Helius is an optional provider.');
  } else {
    await runCheck('Helius RPC getAccountInfo + getTokenSupply', async () => {
      const endpoint = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(process.env.HELIUS_API_KEY)}`;
      const headers = { 'Content-Type': 'application/json' };
      const account = await requestJson(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getAccountInfo',
          params: [TEST_MINT, { encoding: 'jsonParsed', commitment: 'confirmed' }],
        }),
      });
      if (account.error) throw new Error(`getAccountInfo: ${account.error.message ?? 'RPC error'}`);
      const value = account.result?.value;
      if (!value) throw new Error('Sample mint account does not exist on mainnet.');
      const supply = await requestJson(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'getTokenSupply',
          params: [TEST_MINT, { commitment: 'confirmed' }],
        }),
      });
      if (supply.error) throw new Error(`getTokenSupply: ${supply.error.message ?? 'RPC error'}`);
      if (!supply.result?.value) throw new Error('getTokenSupply returned no value.');
      return `RPC reachable; owner=${value.owner}, decimals=${supply.result.value.decimals}.`;
    });
  }

  console.log('Agent Arena real provider connectivity check (manual, low-volume)');
  console.log(`Sample mint: ${TEST_MINT}`);
  for (const result of results) {
    console.log(`${result.status.padEnd(4)} ${result.provider}: ${result.message}`);
  }
  console.log('\nNo fixtures or mock responses were used by this script.');
  const failures = results.filter((result) => result.status === 'FAIL');
  console.log(`${results.length - failures.length}/${results.length} provider checks passed or were skipped.`);
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('Provider verification could not complete:', error);
  process.exitCode = 1;
});
