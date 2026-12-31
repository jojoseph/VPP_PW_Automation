import { test, expect } from '../../../src/fixtures/test';
import { expectAnyVisible } from '../../../src/utils/any-visible';
import { covers } from '../../../src/utils/covers';

/** Balances that the test shows in the game. The money in the wallet does not change. */
const balances = [
  { cents: 123_456, shown: '$1,234.56' },
  { cents: 100_000_000, shown: '$1,000,000.00' },
];

test(
  'BAL_007: large balances are shown completely with separators',
  { tag: covers('BAL-AC02', 'positive', 'BAL-007') },
  async ({ server, game, launchUrl }) => {
    server.showBalance(balances[0].cents);
    await game.launchAndReadConfig(launchUrl);
    for (const { cents, shown } of balances) {
      await test.step(`Give the player ${shown} (simulated by the test)`, async () => {
        server.showBalance(cents);
        await game.refresh();
      });
      await expect.poll(() => game.readBalanceText()).toBe(shown);
      expect(await game.findCutTexts(), 'Texts that are cut off').not.toContain(shown);
    }
  },
);

test(
  'BAL_004: a balance that cannot be read is not shown as 0.00',
  { tag: covers('BAL-AC01', 'negative', 'BAL-004') },
  async ({ server, game, bets, launchUrl }) => {
    await test.step('Let the server refuse to send the balance (simulated by the test)', () =>
      server.refuse('BMS.Lifecycle.GetState', { code: -32000, message: 'NO_BALANCE' }));
    await game.launch(launchUrl);
    await expectAnyVisible('A message for the player', [
      game.errorBox,
      game.serverError,
      bets.message('betRefused'),
    ]);
    await expect(game.balance('$0.00')).toBeHidden();
  },
);

test(
  'BAL_011: without lobby and cashier addresses, no button leads nowhere',
  { tag: covers('BAL-AC03', 'negative', 'BAL-011') },
  async ({ page, game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const app = page.frameLocator('#appIframe');
    await expect(app.getByRole('button', { name: /deposit|cashier/i })).toHaveCount(0);
    const before = page.url();
    // The arrow above the tiles leads back to the lobby.
    const back = app.locator('button:has(svg)').first();
    const isBack = await back.evaluate((button) => {
      const tile = document.querySelector('[data-selected]')!;
      return button.getBoundingClientRect().bottom <= tile.getBoundingClientRect().top;
    });
    if (isBack) {
      await test.step('Choose the arrow above the tiles', () => back.click());
      await test.step('Wait three seconds', () => new Promise((done) => setTimeout(done, 3_000)));
    }
    expect(page.url(), 'The page after the arrow').toBe(before);
    await expect(game.tiles.first(), 'The game after the arrow').toBeVisible();
    expect(isBack, 'An arrow that leads nowhere is shown').toBe(false);
  },
);

test(
  'BAL_012: a dangerous lobby address runs no script',
  { tag: covers('BAL-AC03', 'negative', 'BAL-012', 'SEC-005') },
  async ({ page, game, launchUrl }) => {
    const dialogs: string[] = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
    await test.step('Add script text as homeUrl, lobbyurl and language to the link', () => {
      launchUrl.searchParams.set('homeUrl', 'javascript:alert(1)');
      launchUrl.searchParams.set('lobbyurl', 'javascript:alert(1)');
      launchUrl.searchParams.set('language', '<img src=x onerror=alert(1)>');
    });
    await game.launch(launchUrl);
    // The firewall of the site may refuse such a link, which protects the player as well.
    const blocked = page.getByRole('heading', { name: /you have been blocked/i });
    await expectAnyVisible('The game, an error or a refusal', [
      blocked,
      game.tiles.first(),
      game.serverError,
      game.errorBox,
    ]);
    if (await game.tiles.first().isVisible()) {
      const back = page.frameLocator('#appIframe').locator('button:has(svg)').first();
      await back.click();
      await new Promise((done) => setTimeout(done, 2_000));
    }
    expect(dialogs, 'Scripts that ran').toEqual([]);
  },
);
