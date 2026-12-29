import type { RegistryEntry } from './registry';

/** The environment variable for each text setting. */
const variables = {
  environment: 'TEST_ENV',
  launcherUrl: 'LAUNCHER_URL',
  playerId: 'PLAYER_ID',
  currency: 'PLAYER_CURRENCY',
  jurisdiction: 'PLAYER_JURISDICTION',
  balanceSymbol: 'BALANCE_SYMBOL',
  appVersion: 'APP_VERSION',
} as const;

export interface ProfileRun {
  env: Record<string, string>;
  args: string[];
  /** Lines for Playwright's --test-list file. */
  testList: string[];
}

export function checkProfileName(name: string): void {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
    throw new Error('The profile name may hold only small letters, digits and hyphens.');
  }
}

/** Checks a run profile and turns it into a Playwright run. Throws if anything is not allowed. */
export function readProfile(
  profile: unknown,
  tests: RegistryEntry[],
  environments: Record<string, { launcherUrl: string }>,
): ProfileRun {
  const { version, tests: chosen, settings = {} } = Object(profile);
  if (version !== 1) throw new Error('This profile has an unknown version.');

  const ids: unknown = chosen?.ids;
  if (!Array.isArray(ids) || !ids.length) throw new Error('The profile has no tests.');
  const known = new Map(tests.map((test) => [test.id, test]));
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length) throw new Error(`Tests not found: ${missing.slice(0, 10).join(', ')}`);

  const env: Record<string, string> = {};
  const numbers = { browsers: 1, retries: 0 };
  for (const [name, value] of Object.entries(settings)) {
    if (Object.hasOwn(numbers, name) && Number.isInteger(value)) {
      numbers[name as keyof typeof numbers] = value as number;
    } else if (Object.hasOwn(variables, name) && typeof value === 'string') {
      env[variables[name as keyof typeof variables]] = value;
    } else {
      throw new Error(`The setting "${name}" cannot be used.`);
    }
  }
  if (numbers.browsers < 1 || numbers.browsers > 2) throw new Error('Use one or two browsers.');
  if (numbers.retries < 0 || numbers.retries > 2) throw new Error('Use at most two retries.');
  if (env.TEST_ENV && !Object.hasOwn(environments, env.TEST_ENV)) {
    throw new Error('The environment is not approved.');
  }
  if (env.LAUNCHER_URL) {
    const approved = Object.values(environments).map((item) => new URL(item.launcherUrl).origin);
    const url = URL.canParse(env.LAUNCHER_URL) ? new URL(env.LAUNCHER_URL) : undefined;
    if (!url || url.username || url.search || url.hash || !approved.includes(url.origin)) {
      throw new Error('The launcher URL is not on an approved address.');
    }
  }

  return {
    env,
    args: [`--workers=${numbers.browsers}`, `--retries=${numbers.retries}`],
    testList: [...new Set(ids as string[])].map((id) => {
      const test = known.get(id)!;
      return `${test.file} › ${id}: ${test.title}`;
    }),
  };
}
