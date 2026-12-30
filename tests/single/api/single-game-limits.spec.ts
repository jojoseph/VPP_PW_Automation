import { test, expect } from '../../../src/fixtures/test';
import { expectedRules } from '../../../src/utils/game-rules';

const cents = (amount: number) => Math.round(amount * 100);

test(
  'API_017: the configuration has the expected stakes',
  { tag: ['@single', '@api', '@positive', '@AC-18'] },
  async ({ game, launchUrl }) => {
    const { stakes } = expectedRules();
    const { config } = await game.launchAndReadConfig(launchUrl);
    // The server sends some of them as text, such as "10".
    const shown = {
      minStake: Number(config.minStake),
      maxStake: Number(config.maxStake),
      defaultStake: Number(config.defaultStake),
    };
    expect(shown, 'Stakes in cents').toEqual({
      minStake: cents(stakes.min),
      maxStake: cents(stakes.max),
      defaultStake: cents(stakes.default),
    });
  },
);

test(
  'API_018: the server does not offer stakes that it refuses',
  { tag: ['@single', '@api', '@negative', '@AC-19'] },
  async ({ game, launchUrl }) => {
    const { config } = await game.launchAndReadConfig(launchUrl);
    const divisor = config.stakeDivisor || 1;
    const refused = Object.entries({
      'Smallest stake': Number(config.minStake),
      'Default stake': Number(config.defaultStake),
    })
      .filter(([, stake]) => stake % divisor)
      .map(([name, stake]) => `${name} ${stake} cannot be divided by ${divisor}`);
    expect(refused, 'Stakes that the server refuses').toEqual([]);
  },
);
