import { spawnSync } from 'node:child_process';

const result = spawnSync(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'agent-arena-db',
    '--local',
    '--command',
    'SELECT id, status FROM agents ORDER BY id;',
    '--config',
    'apps/worker/wrangler.toml',
  ],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);

if (result.status !== 0) {
  process.stderr.write(result.stderr || result.stdout);
  process.exit(result.status ?? 1);
}

const output = result.stdout + result.stderr;
const expected = ['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN'];
const missing = expected.filter((agent) => !output.includes(agent));

if (missing.length > 0) {
  process.stderr.write('Database verification failed. Missing agents: ' + missing.join(', ') + '\n');
  process.exit(1);
}

process.stdout.write('D1 verification passed: all five seeded agents are present.\n');
