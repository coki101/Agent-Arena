import process from 'node:process';

const API_BASE_URL = (process.env.API_BASE_URL ?? 'https://agent-arena.agent-arena.workers.dev').replace(/\/+$/, '');
const PAGES_ORIGIN = process.env.PAGES_ORIGIN ?? 'https://agent-arena-web.pages.dev';
const TIMEOUT_MS = Number(process.env.SMOKE_TEST_TIMEOUT_MS ?? 12000);

const results = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSuccess(path) {
  const response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => null);

  assert(response.ok, `${path}: expected HTTP 2xx, received ${response.status}`);
  assert(payload && payload.ok === true, `${path}: expected a successful API envelope`);
  return payload.data;
}

async function check(name, callback) {
  try {
    await callback();
    results.push({ name, status: 'PASS' });
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function main() {
  const [health, database, system, agents, version] = await Promise.all([
    fetchSuccess('/api/health'),
    fetchSuccess('/api/health/database'),
    fetchSuccess('/api/system/status'),
    fetchSuccess('/api/agents'),
    fetchSuccess('/api/version'),
  ]);

  await check('API health', () => {
    assert(health.status === 'healthy', 'API is not healthy');
    assert(health.application === 'agent-arena', 'Unexpected application name');
  });

  await check('D1 health', () => {
    assert(database.status === 'healthy', 'D1 health check did not report healthy');
  });

  await check('System status', () => {
    assert(system.status === 'healthy', 'System status is not healthy');
    assert(system.api?.status === 'healthy', 'API component is not healthy');
    assert(system.database?.status === 'healthy', 'Database component is not healthy');
    assert(system.workersAI?.inferenceChecked === false, 'Unexpected Workers AI inference check');
    assert(system.environment === 'production', 'Worker is not running in production mode');
  });

  await check('Agent catalogue', () => {
    const expected = ['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN'];
    assert(Array.isArray(agents), 'Agent response is not an array');
    assert(agents.length === expected.length, `Expected ${expected.length} agents, received ${agents.length}`);
    const actual = agents.map((agent) => agent.id).sort();
    assert(
      JSON.stringify(actual) === JSON.stringify([...expected].sort()),
      `Unexpected agent IDs: ${actual.join(', ')}`,
    );
    assert(agents.every((agent) => agent.status === 'pending'), 'An agent is not in the initial pending state');
  });

  await check('Application version', () => {
    assert(version.application === 'agent-arena', 'Unexpected application name');
    assert(typeof version.version === 'string' && version.version.length > 0, 'Missing application version');
    assert(version.environment === 'production', 'Version endpoint is not reporting production');
  });

  await check('CORS allows the Pages origin', async () => {
    const response = await fetchWithTimeout(`${API_BASE_URL}/api/agents`, {
      method: 'OPTIONS',
      headers: {
        Origin: PAGES_ORIGIN,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    const allowedOrigin = response.headers.get('access-control-allow-origin');
    const allowedMethods = response.headers.get('access-control-allow-methods') ?? '';

    assert(response.ok, `CORS preflight returned HTTP ${response.status}`);
    assert(allowedOrigin === PAGES_ORIGIN, `Expected Access-Control-Allow-Origin ${PAGES_ORIGIN}, received ${allowedOrigin}`);
    assert(allowedMethods.toUpperCase().includes('GET'), 'CORS does not allow GET');
  });

  await check('CORS rejects an unlisted origin', async () => {
    const unlistedOrigin = 'https://unlisted-origin.invalid';
    const response = await fetchWithTimeout(`${API_BASE_URL}/api/agents`, {
      method: 'OPTIONS',
      headers: {
        Origin: unlistedOrigin,
        'Access-Control-Request-Method': 'GET',
      },
    });
    const allowedOrigin = response.headers.get('access-control-allow-origin');
    assert(allowedOrigin !== unlistedOrigin, 'CORS unexpectedly allowed an unlisted origin');
  });

  const failures = results.filter((result) => result.status === 'FAIL');
  console.log(`Agent Arena production smoke test: ${API_BASE_URL}`);
  for (const result of results) {
    console.log(`${result.status.padEnd(4)} ${result.name}${result.message ? ` — ${result.message}` : ''}`);
  }
  console.log(`\n${results.length - failures.length}/${results.length} checks passed.`);

  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('Production smoke test could not complete:', error);
  process.exitCode = 1;
});
