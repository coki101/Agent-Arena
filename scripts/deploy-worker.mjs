import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const config = await readFile('apps/worker/wrangler.toml', 'utf8');
const databaseId = config.match(/database_id\s*=\s*"([^"]+)"/)?.[1];

if (!databaseId || databaseId === '00000000-0000-0000-0000-000000000000') {
  process.stderr.write(
    'Set the real D1 database_id in apps/worker/wrangler.toml before deploying the Worker.\n',
  );
  process.exit(1);
}

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(
  command,
  ['wrangler', 'deploy', '--config', 'apps/worker/wrangler.toml'],
  { stdio: 'inherit', env: process.env },
);

if (result.error) {
  process.stderr.write(result.error.message + '\n');
  process.exit(1);
}

process.exit(result.status ?? 1);
