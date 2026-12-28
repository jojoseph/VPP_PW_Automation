// Writes the list of available tests and environments for a future UI.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { environments } from '../environments/index.ts';
import { buildRegistry } from '../src/utils/registry.ts';

const output = execFileSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json'],
  { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
);
const tests = buildRegistry(JSON.parse(output).suites);

mkdirSync('reports', { recursive: true });
writeFileSync(
  'reports/test-registry.json',
  JSON.stringify({ version: 1, environments: Object.keys(environments), tests }, null, 2),
);
console.log(`Wrote ${tests.length} tests to reports/test-registry.json`);
