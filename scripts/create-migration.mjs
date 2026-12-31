import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const directory = join(process.cwd(), 'migrations');
const requestedName = process.argv[2] ?? 'change';
const slug = requestedName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

if (!slug) {
  throw new Error('Provide a migration name containing at least one letter or number.');
}

const entries = await readdir(directory);
const numbers = entries
  .map((name) => /^(\d{4})_.*\.sql$/.exec(name))
  .filter((match) => match !== null)
  .map((match) => Number(match[1]));

const nextNumber = String(Math.max(0, ...numbers) + 1).padStart(4, '0');
const filePath = join(directory, nextNumber + '_' + slug + '.sql');

await writeFile(
  filePath,
  '-- Describe the schema change and keep the migration safe to re-run where possible.\n\n',
  { flag: 'wx' },
);

process.stdout.write('Created ' + filePath + '\n');
