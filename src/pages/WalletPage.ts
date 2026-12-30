import { expect, type Locator, type Page } from '@playwright/test';
import type { singleGame, SinglePlayer } from '../../test-data/player';
import { step } from '../utils/step';

/** The wallet page: manages players and creates launch URLs for Single Game Launch. */
export class WalletPage {
  /** The latest message box. The page uses them for both good and bad news. */
  private message = '';

  constructor(private readonly page: Page) {
    page.on('dialog', async (dialog) => {
      this.message = dialog.message();
      await dialog.accept();
    });
  }

  @step('Open the wallet {0}')
  async open(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'load' });
  }

  /** Adds the player only if it is not already listed, and checks that it was saved. */
  @step(
    ({ id, currency, country }: SinglePlayer) =>
      `Find player ${id} in the list. If it is missing, add it with currency ${currency} and country ${country}`,
  )
  async ensurePlayer(player: SinglePlayer): Promise<void> {
    if (await this.isListed(player.id)) return;
    await this.page.locator('#playerid').fill(player.id);
    await this.page.locator('#playerscurrency').selectOption(player.currency);
    await this.page.locator('#playerscountry').fill(player.country);
    this.message = '';
    await this.button('Add player').click();
    await expect(async () => {
      expect(
        await this.isListed(player.id),
        `The wallet did not save the player ${player.id}. ${this.message}`,
      ).toBe(true);
    }).toPass({ timeout: 15_000 });
  }

  /** Everyone on the environment shares this setting, so it is changed only when it is wrong. */
  @step('Under Base URL, check that {0} is set')
  async ensureBaseUrl(url: string): Promise<void> {
    const read = () =>
      this.page.evaluate(async () => {
        const response = await fetch('./wallet/nyxStubWebapp/getBaseUrls');
        return ((await response.json()) as { selectedUrl: string }).selectedUrl;
      });
    if ((await read()) === url) return;
    await this.page.getByRole('link', { name: 'Base URL' }).click();
    await this.page.locator('#virgoBaseUrl').fill(url);
    await this.button('Set / Update').click();
    await expect.poll(read, { message: 'The wallet should save the base URL' }).toBe(url);
  }

  @step(
    (player: SinglePlayer, game: typeof singleGame, language: string) =>
      `Under Connection management, enter game ${game.gameId}, operator ${game.operatorId} and player ${player.id}, and get a session. Choose currency ${player.currency}, language ${language} and client type ${game.device}, then choose Generate URL`,
  )
  async createLaunchUrl(
    player: SinglePlayer,
    game: typeof singleGame,
    language: string,
  ): Promise<URL> {
    await this.page.getByRole('link', { name: /Connection\s+management/ }).click();
    await this.page.locator('#gameid').fill(game.gameId);
    await this.page.locator('#operatorid').fill(game.operatorId);
    await this.page.locator('#sessionsplayerid').fill(player.id);
    await this.button('Get session for').click();
    await expect(
      this.page.locator('#sessionid'),
      'The wallet should create a session ID',
    ).not.toHaveValue('', { timeout: 15_000 });
    await this.page.locator('#currency').selectOption(player.currency);
    await this.page.locator('#lang').fill(language);
    await this.page.locator('#clienttype').selectOption(game.device);
    await this.button('Generate URL').click();

    const link = this.page.locator('#gameLaunchURL');
    await expect(link, 'The wallet should create a launch URL').not.toBeEmpty({ timeout: 15_000 });
    const url = new URL((await link.textContent())!);
    url.searchParams.set('gameid', game.gameId);
    return url;
  }

  private async isListed(id: string): Promise<boolean> {
    const answer = this.page.waitForResponse(
      (r) => r.url().endsWith('/wallet/players') && r.request().method() === 'GET',
    );
    await this.button('Refresh list').click();
    const players = JSON.parse(await (await answer).text()) as { id: string }[];
    return players.some((player) => player.id === id);
  }

  private button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }
}
