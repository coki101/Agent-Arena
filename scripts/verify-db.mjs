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

const expectedTables = ['agents', 'system_events', 'system_metadata'];
const expectedAgents = ['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN'];

try {
  const tables = query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
  ).map((row) => row.name);

  assert(
    JSON.stringify(tables) === JSON.stringify(expectedTables),
    'Unexpected D1 tables. Expected: ' + expectedTables.join(', ') + '; received: ' + tables.join(', '),
  );

  const agents = query('SELECT id, status FROM agents ORDER BY id;');
  const actualIds = agents.map((agent) => agent.id).sort();
  const sortedExpected = [...expectedAgents].sort();

  assert(
    JSON.stringify(actualIds) === JSON.stringify(sortedExpected),
    'The D1 agent catalogue does not contain exactly the five expected agents.',
  );

  query("UPDATE agents SET status = 'active' WHERE id = 'SCOUT';");
  runSeed();

  const scout = query("SELECT id, status FROM agents WHERE id = 'SCOUT';")[0];
  assert(scout?.status === 'active', 'Re-running the seed overwrote the SCOUT status.');

  query("UPDATE agents SET status = 'pending' WHERE id = 'SCOUT';");

  process.stdout.write(
    'D1 local verification passed: 3 tables, 5 unique agents, basic query, idempotent seed.\n',
  );
} catch (error) {
  try {
    query("UPDATE agents SET status = 'pending' WHERE id = 'SCOUT';");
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
