import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import type { LobbyConfig } from '../utils/game-config';
import { phrase, readAmount } from '../utils/language';
import { findCutText, readLines } from '../utils/screen-text';
import { anyPrice } from '../utils/odds';
import { labelOf, note, step } from '../utils/step';
import type { ShownBet } from '../utils/bet-money';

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
  /** On narrow screens the slip is behind this bar. */
  private readonly slipBar: Locator;
  /** The box that says that the event of the bet has closed. */
  readonly closedBox: Locator;
  private readonly gotIt: Locator;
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
    this.gotIt = this.app.getByRole('button', { name: new RegExp(`^${words('gotIt')}$`, 'i') });
    this.slipBar = this.app.getByRole('button', { name: new RegExp(`^${words('betslip')}$`, 'i') });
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
    this.closedBox = this.app
      .frameLocator('iframe[srcdoc]')
      .getByRole('heading', { name: new RegExp(words('noMoreBets'), 'i') })
      .describe('the box "No more bets"');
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
    await this.page.addLocatorHandler(
      this.gotIt.first(),
      async () => {
        // The newest one is on top. It can close by itself, so a missed click does not matter.
        await this.gotIt
          .last()
          .click({ timeout: 2_000 })
          .catch(() => undefined);
      },
      { noWaitAfter: true },
    );
  }

  /** Stops closeNotices(), for tests that read a notice or a message with the button "Got it". */
  async keepNotices(): Promise<void> {
    await this.page.removeLocatorHandler(this.gotIt.first());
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
    await this.accountLoaded();
    return { config, server: new URL(answer.url()).origin };
  }

  /** Until then, the slip shows NaN and undefined. Phones show no "Account". */
  private async accountLoaded(): Promise<void> {
    await expect
      .poll(async () => (await this.slipBar.isVisible()) || /\d/.test(await this.readAccount()), {
        message: 'The account has loaded',
      })
      .toBe(true);
  }

  private async readAccount(): Promise<string> {
    return (await this.amount.isVisible()) ? this.amount.innerText() : '';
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

  /** Selects the tile of a game by its name. Returns the ID of the game. */
  async openGame(name: RegExp): Promise<string> {
    const names = (await this.listTiles()).map((tile) => tile.name);
    const index = names.findIndex((text) => name.test(text));
    if (index < 0) throw new Error(`No tile is named ${name}. There are: ${names.join(', ')}`);
    const { id, hasEvents } = await this.openTile(index);
    expect(hasEvents, `${names[index]} should show events`).toBe(true);
    return id;
  }

  @step('Refresh the page')
  async refresh(): Promise<void> {
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(this.tiles.first().describe('the first tile')).toBeVisible();
    await expect(this.events.first().describe('the first event')).toBeVisible();
    await this.accountLoaded();
  }

  /** The times under the video, such as 03:05 PM. */
  async listTimes(): Promise<string[]> {
    return (await this.events.allInnerTexts()).map((text) => text.trim());
  }

  @step((index: number) => `Choose event ${index + 1} of the list`)
  async openEvent(index: number): Promise<string> {
    const event = this.events.nth(index);
    const time = (await event.innerText()).trim();
    await note(`Choose the event at ${time}`);
    await event.click();
    return time;
  }

  /** The time of the event that is coloured as chosen. */
  async chosenTime(): Promise<string> {
    return this.events.evaluateAll((events) => {
      const colour = (item: Element) => getComputedStyle(item).backgroundColor;
      const usual = events.map(colour);
      const odd = events.find((_, index) => usual.filter((c) => c === usual[index]).length === 1);
      return odd?.textContent?.trim() ?? '';
    });
  }

  /** Places what is on the slip, and waits for the confirmation. */
  async placeAndConfirm(): Promise<void> {
    // The message of the bet before stays for some seconds.
    await expect(this.placedMessage).toBeHidden();
    await this.placeBet();
    expect(await this.readBetAnswer(), 'The answer to the bet').toBe('placed');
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
      if (!(await this.stake.isVisible())) {
        // The bar shows the number of bets.
        const hasBet =
          (await this.slipBar.isVisible()) && /[1-9]/.test(await this.slipBar.innerText());
        if (hasBet) await this.slipBar.click({ timeout: 5_000 });
        else await this.prices.first().click({ timeout: 5_000 });
      }
      await expect(this.stake).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    return Number(await this.stake.inputValue());
  }

  /** Opens the game whose events follow each other fastest, or the first one without Soccer. */
  async openQuickGame(): Promise<void> {
    const names = (await this.listTiles()).map((tile) => tile.name);
    await this.openTile(
      Math.max(
        0,
        names.findIndex((name) => /soccer/i.test(name)),
      ),
    );
  }

  /** Adds the next prices of the open event, after the first one that addBet() chose. */
  @step('Add bets until {0} are on the slip')
  async addMoreBets(total: number): Promise<void> {
    for (let index = await this.stake.count(); index < total; index++) {
      await note(`Click the price ${await labelOf(this.prices.nth(index))}`);
      // As in addBet(), a click can be lost.
      await expect(async () => {
        if ((await this.stake.count()) === index) {
          await this.prices.nth(index).click({ timeout: 5_000 });
        }
        await expect(this.stake).toHaveCount(index + 1, { timeout: 4_000 });
      }).toPass({ timeout: 30_000 });
    }
  }

  @step('Enter the stake {0} for each bet')
  async enterStakes(value: string): Promise<void> {
    for (const box of await this.stake.all()) await box.fill(value);
    // The slip calculates the payout again when the box is left.
    await this.stake.last().blur();
  }

  /** Each bet on the slip, with the payout that is shown for it. */
  async readSlip(): Promise<ShownBet[]> {
    const texts = await this.stake.evaluateAll((boxes) =>
      boxes.map((box) => {
        let card = box.parentElement!;
        while (card.parentElement && !card.querySelector('h3')) card = card.parentElement;
        const lines = [...card.querySelectorAll('span')].map((item) => item.textContent.trim());
        return [card.querySelector('h3')?.textContent.trim() ?? '', lines[0], lines.at(-1)!];
      }),
    );
    return texts.map(([selection, market, payout]) => ({
      selection,
      market,
      amount: readAmount(payout),
    }));
  }

  /** The sums at the bottom of the slip. */
  async readTotals(): Promise<{ cost: number; payout: number }> {
    const [cost, payout] = await this.placeButton.locator('h5').allInnerTexts();
    return { cost: readAmount(cost), payout: readAmount(payout) };
  }

  /** The newest settled bets, with the amount that was won. */
  @step('Open HISTORY with Show More')
  async readHistory(): Promise<ShownBet[]> {
    await this.app
      .getByText(new RegExp(`^${phrase('single', 'showMore', this.language)}$`, 'i'))
      .click();
    const games = this.app.locator('img[alt$=" sport"]');
    await expect(
      this.app.locator('h1:not([data-selected] *)').first().describe('the history'),
    ).toBeVisible();
    await expect(games.first().describe('the first bet in the history')).toBeVisible();
    const texts = await games.evaluateAll((images) =>
      images.map((image) => {
        let card = image.parentElement!;
        while (card.parentElement && card.querySelectorAll('h3').length < 2) {
          card = card.parentElement;
        }
        const [selection, won] = [...card.querySelectorAll('h3')].map((item) => item.textContent);
        return [selection, card.querySelector('h5')?.textContent ?? '', won];
      }),
    );
    return texts.map(([selection, market, won]) => ({
      selection: selection.trim(),
      market: market.trim(),
      amount: readAmount(won),
    }));
  }

  /** An open slip covers the menu, so tests that use the menu clear it first. */
  @step('Remove all bets from the slip')
  async clearSlip(): Promise<void> {
    await this.app
      .getByText(new RegExp(`^\\s*${phrase('single', 'removeAll', this.language)}\\s*$`, 'i'))
      .click();
    await expect(this.stake).toBeHidden();
  }

  /** The game shows this in English when its session has ended. */
  get connectionLost(): Locator {
    return this.app
      .getByText(/connection has been lost/i)
      .first()
      .describe('the message that the connection is lost');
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
