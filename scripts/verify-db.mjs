import { spawnSync } from 'node:child_process';

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const configArgs = ['--config', 'apps/worker/wrangler.toml'];

const runWrangler = (args) => {
  const result = spawnSync(
    npx,
    ['wrangler', ...args, ...configArgs],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || 'Wrangler command failed.');
  }

  return result.stdout.trim();
};

const query = (sql) => {
  const output = runWrangler([
    'd1',
    'execute',
    'agent-arena-db',
    '--local',
    '--json',
    '--command',
    sql,
  ]);

  const parsed = JSON.parse(output);
  if (!Array.isArray(parsed)) {
    throw new Error('Wrangler returned an unexpected D1 JSON result.');
  }

  return parsed.flatMap((entry) => entry.results ?? []);
};

const runSeed = () => {
  runWrangler([
    'd1',
    'execute',
    'agent-arena-db',
    '--local',
    '--json',
    '--file=scripts/seed.sql',
  ]);
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const expectedTables = [
  'agents',
  'api_rate_limits',
  'ingestion_locks',
  'ingestion_runs',
  'market_observations',
  'market_snapshots',
  'ohlcv_candles',
  'pools',
  'price_discrepancies',
  'provider_cache',
  'provider_health',
  'provider_token_status',
  'provider_usage',
  'system_events',
  'system_metadata',
  'token_pools',
  'token_sources',
  'tokens',
];
const expectedAgents = ['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN'];
const allowedStatuses = ['pending', 'active', 'disabled'];
let originalScoutStatus;

const restoreScoutStatus = () => {
  if (originalScoutStatus && allowedStatuses.includes(originalScoutStatus)) {
    query(
      "UPDATE agents SET status = '" + originalScoutStatus + "' WHERE id = 'SCOUT';",
    );
    originalScoutStatus = undefined;
  }
};

try {
  const tables = query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations' AND substr(name, 1, 4) <> '_cf_' ORDER BY name;",
  ).map((row) => row.name);

  assert(
    JSON.stringify(tables) === JSON.stringify(expectedTables),
    'Unexpected D1 tables. Expected: ' + expectedTables.join(', ') + '; received: ' + tables.join(', '),
  );

  const appliedMigrations = query('SELECT name FROM d1_migrations ORDER BY name;')
    .map((row) => row.name);
  for (const migration of ['0001_initial_schema.sql', '0002_market_data.sql']) {
    assert(appliedMigrations.includes(migration), 'Missing applied migration ' + migration + '.');
  }

  const requiredIndexes = [
    ['tokens', 'tokens_last_seen_idx'],
    ['pools', 'pools_base_mint_idx'],
    ['market_observations', 'market_observations_mint_fetched_idx'],
    ['market_observations', 'market_observations_idempotent_idx'],
    ['market_snapshots', 'market_snapshots_run_token_idx'],
    ['ohlcv_candles', 'ohlcv_pool_time_idx'],
    ['provider_cache', 'provider_cache_expiry_idx'],
    ['api_rate_limits', 'api_rate_limits_bucket_idx'],
  ];
  for (const [table, indexName] of requiredIndexes) {
    const indexes = query("PRAGMA index_list('" + table + "');");
    assert(
      indexes.some((index) => index.name === indexName),
      'Missing required index ' + indexName + ' on table ' + table + '.',
    );
  }

  const agents = query('SELECT id, status FROM agents ORDER BY id;');
  const actualIds = agents.map((agent) => agent.id).sort();
  const sortedExpected = [...expectedAgents].sort();

  assert(
    JSON.stringify(actualIds) === JSON.stringify(sortedExpected),
    'The D1 agent catalogue does not contain exactly the five expected agents.',
  );

  const scoutBefore = agents.find((agent) => agent.id === 'SCOUT');
  assert(
    typeof scoutBefore?.status === 'string' && allowedStatuses.includes(scoutBefore.status),
    'SCOUT has an unexpected status value.',
  );
  originalScoutStatus = scoutBefore.status;

  query("UPDATE agents SET status = 'active' WHERE id = 'SCOUT';");
  runSeed();

  const scoutAfterSeed = query("SELECT id, status FROM agents WHERE id = 'SCOUT';")[0];
  assert(
    scoutAfterSeed?.status === 'active',
    'Re-running the seed overwrote the SCOUT status.',
  );

  restoreScoutStatus();

  process.stdout.write(
    'D1 local verification passed: 18 application tables, 2 migrations, required indexes, 5 unique agents, basic query, idempotent seed.\n',
  );
} catch (error) {
  try {
    restoreScoutStatus();
  } catch {
    // Preserve the original verification error if the local database is unavailable.
  }

  process.stderr.write(
    'D1 local verification failed: ' +
      (error instanceof Error ? error.message : 'Unknown error') +
      '\n',
  );
  process.exit(1);
}
