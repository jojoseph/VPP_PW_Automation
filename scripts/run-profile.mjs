// Runs the tests of run-profiles/<PROFILE>.json. Used by the pipeline.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { environments } from '../environments/index.ts';
import { buildRegistry } from '../src/utils/registry.ts';
import { checkProfileName, readProfile } from '../src/utils/run-profile.ts';

const cli = 'node_modules/@playwright/test/cli.js';
const listFile = 'reports/selected-tests.txt';

function list(env, ...args) {
  const output = execFileSync(
    process.execPath,
    [cli, 'test', '--list', '--reporter=json', ...args],
    {
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      env: { ...env, PW_TEST_REPORTER: '' },
    },
  );
  return buildRegistry(JSON.parse(output).suites);
}

try {
  const name = process.env.PROFILE ?? '';
  checkProfileName(name);
  const profile = JSON.parse(readFileSync(`run-profiles/${name}.json`, 'utf8'));
  const run = readProfile(profile, list(process.env), environments);
  const env = { ...process.env, ...run.env };

  mkdirSync('reports', { recursive: true });
  writeFileSync(listFile, run.testList.join('\n') + '\n');
  // Playwright silently skips a test that it cannot find, so count them first.
  const found = list(env, '--test-list', listFile).length;
  if (found !== run.testList.length) {
    throw new Error(`Playwright found ${found} of ${run.testList.length} tests.`);
  }

  console.log(`Running ${found} tests from profile ${name}`);
  const { status } = spawnSync(
    process.execPath,
    [cli, 'test', '--test-list', listFile, ...run.args],
    {
      stdio: 'inherit',
      env,
    },
  );
  process.exitCode = status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
