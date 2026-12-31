import { access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const projectName = process.env.CLOUDFLARE_PAGES_PROJECT_NAME;
const apiOrigin = process.env.VITE_API_BASE_URL;

if (!projectName) {
  process.stderr.write('Set CLOUDFLARE_PAGES_PROJECT_NAME before deploying Pages.\n');
  process.exit(1);
}

if (!apiOrigin || !/^https:\/\/[^/]+$/.test(apiOrigin)) {
  process.stderr.write(
    'Set VITE_API_BASE_URL to the HTTPS origin of the deployed Worker (no path or trailing slash).\n',
  );
  process.exit(1);
}

const run = (args) => {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: process.env,
  });

  if (result.error) {
    process.stderr.write(result.error.message + '\n');
    process.exit(1);
  }

  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(['run', 'build:web']);
await access('apps/web/dist');

const wrangler = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(
  wrangler,
  [
    'wrangler',
    'pages',
    'deploy',
    'apps/web/dist',
    '--project-name',
    projectName,
    '--branch',
    'main',
  ],
  { stdio: 'inherit', env: process.env },
);

if (result.error) {
  process.stderr.write(result.error.message + '\n');
  process.exit(1);
}

process.exit(result.status ?? 1);
