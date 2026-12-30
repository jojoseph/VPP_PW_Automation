import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import type { LobbyConfig } from '../utils/game-config';
import { phrase, readAmount } from '../utils/language';
import { findCutText, readLines } from '../utils/screen-text';
import { anyPrice } from '../utils/odds';
import { labelOf, note, step } from '../utils/step';

export interface Tile {
  name: string;
  /** LIVE or the time of the next event. */
  time: string;
  hasIcon: boolean;
}

/** A game opened with Single Game Launch: one game on each tile, and no sub games. */
export class SingleGamePage {
  readonly tiles: Locator;
  /** Times of the events of the selected tile. */
  readonly events: Locator;
  readonly stake: Locator;
  readonly placedMessage: Locator;
  readonly errorBox: Locator;
  readonly serverError: Locator;
  private readonly app: FrameLocator;
  private readonly amount: Locator;
  /** In any odds format. */
  readonly prices: Locator;
  /** The game whose events were asked for last. */
  private channel = '';

  constructor(
    private readonly page: Page,
    private readonly language: string,
  ) {
    const words = (key: Parameters<typeof phrase<'single'>>[1]) => phrase('single', key, language);
    this.app = page.frameLocator('#appIframe');
    // Names of the other classes are generated, so tests use what the player sees.
    this.tiles = this.app.locator('[data-selected]').describe('the tiles');
    this.events = this.app
      .locator('.scrollable button')
      .filter({ hasText: /\d:\d\d/ })
      .describe('the events');
    this.stake = this.app.locator('input[inputmode="decimal"]').describe('the stake');
    this.placedMessage = this.app
      .getByText(new RegExp(words('placed')))
      .describe('the message that the bet was placed');
    this.serverError = this.app
      .getByText('Internal Server Error')
      .describe('the server error page');
    this.errorBox = this.app
      .frameLocator('iframe[srcdoc]')
      .getByRole('heading', { name: /an error has occurred/i })
      .describe('the error box');
    this.amount = this.app
      .getByText(new RegExp(`^${words('account')}$`, 'i'))
      .locator('xpath=following-sibling::h2[1]')
      .describe('the balance');
    // Only in the column with the tiles. The column beside it shows amounts, such as $1.00.
    this.prices = this.app
      .locator('.MuiGrid2-root:not(.MuiGrid2-container):has([data-selected]) h3')
      .filter({ hasText: anyPrice })
      .filter({ visible: true })
      .describe('the prices');
    page.on('request', (request) => {
      const id = /\/channel\/([^/]+)\/nextEvents/.exec(request.url())?.[1];
      if (id) this.channel = decodeURIComponent(id);
    });
  }

  /** "Virtual Sports Notice" is shown only sometimes, and covers the page. It can be shown twice. */
  async closeNotices(): Promise<void> {
    const buttons = this.app.getByRole('button', {
      name: new RegExp(`^${phrase('single', 'gotIt', this.language)}$`, 'i'),
    });
    await this.page.addLocatorHandler(
      buttons.first(),
      async () => {
        // The newest one is on top. It can close by itself, so a missed click does not matter.
        await buttons
          .last()
          .click({ timeout: 2_000 })
          .catch(() => undefined);
      },
      { noWaitAfter: true },
    );
  }

  /** The lines of text on the screen. */
  async readTexts(): Promise<string[]> {
    return readLines(this.app.locator('body'));
  }

  async findCutTexts(): Promise<string[]> {
    return findCutText(this.app.locator('body'), '');
  }

  async readBalanceText(): Promise<string> {
    return this.amount.innerText();
  }

  @step('Open the launch link')
  async launch(url: URL): Promise<void> {
    await this.page.goto(url.href, { waitUntil: 'domcontentloaded' });
  }

  /** Launches, waits for the tiles, and returns the configuration and its server. */
  async launchAndReadConfig(url: URL): Promise<{ config: LobbyConfig; server: string }> {
    const response = this.page.waitForResponse(/\/bms-logic\/embed\/v1\/config/, {
      timeout: 60_000,
    });
    await this.launch(url);
    const answer = await response;
    const config = (await answer.json()) as LobbyConfig;
    await expect(this.tiles.first().describe('the first tile')).toBeVisible();
    await expect(this.events.first().describe('the first event')).toBeVisible();
    return { config, server: new URL(answer.url()).origin };
  }

  balance(symbol: string): Locator {
    return this.amount.filter({ hasText: symbol }).describe('the balance');
  }

  async readBalance(): Promise<number> {
    return readAmount(await this.amount.innerText());
  }

  async listTiles(): Promise<Tile[]> {
    return this.tiles.evaluateAll((tiles) =>
      tiles.map((tile) => ({
        time: tile.querySelector('h4')?.textContent?.trim() ?? '',
        name: tile.querySelector('h4')?.nextElementSibling?.textContent?.trim() ?? '',
        hasIcon: !!tile.querySelector('img')?.naturalWidth,
      })),
    );
  }

  /** Selects a tile. Returns the ID of its game, and whether it shows events. */
  @step((index: number) => `Select tile ${index + 1} from the left`)
  async openTile(index: number): Promise<{ id: string; hasEvents: boolean }> {
    const tile = this.tiles.nth(index);
    if ((await tile.getAttribute('data-selected')) !== 'true') {
      const asked = this.page
        .waitForRequest(/\/channel\/[^/]+\/nextEvents/, { timeout: 10_000 })
        .catch(() => undefined);
      await tile.click();
      await asked;
    }
    await expect(tile).toHaveAttribute('data-selected', 'true');
    const hasEvents = await this.events
      .first()
      .waitFor({ timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );
    return { id: this.channel, hasEvents };
  }

  /** Opens an event that starts later, and shows its prices. */
  @step('Choose a later event')
  async openLaterEvent(): Promise<void> {
    // The first event may close while the bet is prepared.
    const event = this.events.nth(2);
    await note(`Choose the event at ${(await event.innerText()).trim()}`);
    await event.click();
    // Soccer keeps its prices in closed sections.
    const closed = this.app.locator('.MuiCollapse-hidden:has(h3)').first();
    const shown = await this.prices
      .first()
      .waitFor({ timeout: 4_000 })
      .then(
        () => true,
        () => false,
      );
    if (!shown) await closed.locator('xpath=preceding-sibling::*[1]').click({ timeout: 5_000 });
    await expect(this.prices.first().describe('the first price')).toBeVisible();
  }

  /** Puts one bet on the slip, for an event that starts later. Returns the suggested stake. */
  @step('Choose a later event and put one bet on the slip')
  async addBet(): Promise<number> {
    await this.openLaterEvent();
    await note(`Click the price ${await labelOf(this.prices.first())}`);
    // A click is lost if the prices of the event are just being replaced.
    await expect(async () => {
      if (!(await this.stake.isVisible())) await this.prices.first().click({ timeout: 5_000 });
      await expect(this.stake).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    return Number(await this.stake.inputValue());
  }

  /** An open slip covers the menu, so tests that use the menu clear it first. */
  @step('Remove all bets from the slip')
  async clearSlip(): Promise<void> {
    await this.app
      .getByText(new RegExp(`^\\s*${phrase('single', 'removeAll', this.language)}\\s*$`, 'i'))
      .click();
    await expect(this.stake).toBeHidden();
  }

  /** Shown only when the bet can be placed. */
  get placeButton(): Locator {
    const text = ['placeBet', 'placeBetWithStake'] as const;
    const name = text.map((key) => phrase('single', key, this.language)).join('|');
    return this.app
      .getByRole('button', { name: new RegExp(`^(?:${name})`, 'i') })
      .describe('the button that places the bet');
  }

  @step('Click the button that places the bet')
  async placeBet(): Promise<void> {
    await this.placeButton.click();
  }

  /** Types like a player does, because the slip checks every key. */
  @step('Type the stake {0}')
  async typeStake(value: string): Promise<void> {
    await this.stake.click();
    await this.stake.press('ControlOrMeta+A');
    await this.stake.pressSequentially(value);
  }

  /** The price of the bet on the slip, as it is shown there. */
  async readSlipPrice(): Promise<string> {
    return this.stake.evaluate((input, pattern) => {
      const price = new RegExp(pattern);
      for (let area = input.parentElement; area; area = area.parentElement) {
        const line = area.innerText.split('\n').find((text) => price.test(text));
        if (line) return line.trim();
      }
      return '';
    }, anyPrice.source);
  }

  /** The prices on the screen, in any format. */
  async readPrices(): Promise<string[]> {
    return (await this.prices.allInnerTexts()).map((text) => text.trim());
  }

  /** Waits until the game confirms the bet or shows an error. */
  @step('Wait until the game confirms the bet or shows an error')
  async readBetAnswer(): Promise<'placed' | 'error'> {
    let answer: 'placed' | 'error' | '' = '';
    await expect
      .poll(async () => {
        if (await this.placedMessage.isVisible()) answer = 'placed';
        else if (await this.errorBox.isVisible()) answer = 'error';
        return answer;
      }, 'The game should confirm the bet or show an error')
      .not.toBe('');
    return answer as 'placed' | 'error';
  }

  /** The costs of the bets under My Active Bets. The game shows this tab after a bet. */
  async readActiveBets(): Promise<number[]> {
    const costs = this.app.getByText(
      new RegExp(`^${phrase('single', 'totalCost', this.language)}:`, 'i'),
    );
    return (await costs.allInnerTexts()).map((text) => readAmount(text));
  }
}
