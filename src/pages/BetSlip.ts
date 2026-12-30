import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { phrase, readAmount } from '../utils/language';
import { labelOf, note, step } from '../utils/step';

/** The odds of the open event and the bet slip beside them. */
export class BetSlip {
  readonly stakes: Locator;
  /** Shown over the odds when the event no longer takes bets. */
  readonly closedMessage: Locator;
  readonly alert: Locator;
  /** Totals of the tab that is shown. */
  readonly totalStake: Locator;
  readonly totalReturns: Locator;
  private readonly app: FrameLocator;
  private readonly odds: Locator;
  private readonly tab: Locator;

  constructor(
    private readonly page: Page,
    private readonly language: string,
  ) {
    this.app = page.frameLocator('#appIframe');
    this.stakes = this.app.locator('[id^="stakeInput_"]').describe('the bets on the slip');
    this.closedMessage = this.app.locator('#overlayText').describe('the message over the odds');
    this.alert = this.app
      .getByText(this.words('^', ['slipFull', 'stakeLimits', 'tooLate']))
      .describe('the alert');
    this.totalStake = this.app.locator('#total_stake_value');
    this.totalReturns = this.app.locator('#total_returns_value');
    this.odds = this.app
      .locator('#gameCard')
      .getByText(/^[+-]\d{3,}$/)
      .filter({ visible: true });
    this.tab = this.app.getByText(this.words('^', ['slip'], '$')).locator('..');
  }

  /** Matches these texts of the game, in the language of the test or in English. */
  words(
    start: string,
    keys: Parameters<typeof phrase<'multi'>>[1][],
    end: string = '',
    flags = 'i',
  ): RegExp {
    const all = keys.map((key) => phrase('multi', key, this.language)).join('|');
    return new RegExp(`${start}\\s*(?:${all})\\s*${end}`, flags);
  }

  /** Opens the earliest event that takes bets, so that bets settle soon. */
  @step('Open an event that takes bets')
  async openEarliestEvent(skip = 0): Promise<void> {
    const events = this.app.locator('[id^="gameEventTab_"]');
    await expect(events.first().describe('the first event')).toBeVisible();
    await this.page.waitForTimeout(1000); // The message appears after the event.
    if (!skip && !(await this.closedMessage.count())) return;
    // Matchday has only three events.
    const last = (await events.count()) - 1;
    const event = events.nth(Math.min(Math.max(1, skip), last));
    await note(`Choose the event at ${(await event.innerText()).trim()}`);
    await event.click({ timeout: 5_000 });
    await expect(this.closedMessage).toHaveCount(0, { timeout: 10_000 });
  }

  /** Adds random selections and waits until the slip counts them. */
  @step('Put {0} random bets on the slip')
  async addRandom(amount: number): Promise<void> {
    await expect(this.odds.first().describe('the first price')).toBeVisible({ timeout: 15_000 });
    const total = await this.odds.count();
    const order = Array.from({ length: total }, (_, index) => index).sort(
      () => Math.random() - 0.5,
    );
    const target = (await this.stakes.count()) + amount;
    let unused = 0;
    for (const index of order) {
      const before = await this.stakes.count();
      if (before >= target) break;
      if (await this.closedMessage.count()) throw new Error('The event closed before the bet');
      const label = await labelOf(this.odds.nth(index));
      // Another part of the page can cover a price, so try the next one.
      const clicked = await this.odds
        .nth(index)
        .click({ timeout: 2_000 })
        .then(
          () => true,
          () => false,
        );
      if (!clicked && ++unused < 5) continue;
      if (!clicked) break;
      // A price can be replaced by a tick for a moment, which moves the others in the list.
      const changed = await expect
        .poll(() => this.stakes.count(), { timeout: 2_000 })
        .not.toBe(before)
        .then(
          () => true,
          () => false,
        );
      if (!changed && ++unused < 5) continue;
      if (!changed) break;
      // Some prices are shown twice. The second click removes the bet, so add it again.
      if ((await this.stakes.count()) < before) {
        await this.odds.nth(index).click({ timeout: 5_000 });
        await expect(this.stakes).toHaveCount(before);
      }
      await note(`Click the price ${label}`);
    }
    // In Matchday, prices from two matches also add an accumulator, so there can be more.
    expect(await this.stakes.count(), 'Bets on the slip').toBeGreaterThanOrEqual(amount);
  }

  /** Clicks one more price without expecting it to fit. Selected prices must not be clicked again. */
  @step('Click one more price')
  async addAt(index: number): Promise<void> {
    await note(`Click the price ${await labelOf(this.odds.nth(index))}`);
    await this.odds.nth(index).click({ timeout: 5_000 });
  }

  /** Whether the number beside "Slip" matches the bets. */
  async showsCount(): Promise<boolean> {
    return this.expectCount(await this.stakes.count()).then(
      () => true,
      () => false,
    );
  }

  async expectCount(count: number): Promise<void> {
    // The badge shows "+9" when there are more than nine bets.
    const badge = count > 9 ? '\\+9' : `(^|\\D)${count}(\\D|$)`;
    await expect(this.tab).toContainText(new RegExp(badge), { timeout: 10_000 });
    await expect(this.stakes).toHaveCount(count);
  }

  /** Gives every bet a stake. Without a value, each gets a random one from 0.10 to 1.00. */
  @step('Enter the stakes')
  async setStakes(value?: string): Promise<number[]> {
    const stakes: number[] = [];
    // The app removes bets when their event starts, so do not wait long for one.
    for (const input of await this.stakes.all()) {
      const stake = value ?? (0.1 + Math.floor(Math.random() * 91) / 100).toFixed(2);
      stakes.push(Number(stake));
      await input.fill(stake, {
        timeout: 5_000,
      });
    }
    await note(`Stakes, from the first bet: ${stakes.join(', ')}`);
    return stakes;
  }

  /** Shows the placed bets that are not settled yet, and returns their stakes. */
  async readOpenBets(): Promise<number[]> {
    await this.app.locator('#placed_bets_tab').click({ timeout: 5_000 });
    const rows = this.app.getByText(this.words('^', ['stake'], ':\\s*$')).locator('..');
    return (await rows.allInnerTexts()).map((text) => readAmount(text));
  }

  async showSlip(): Promise<void> {
    await this.app.locator('#open_bets_tab').click({ timeout: 5_000 });
  }

  /** Price of the first bet on the slip, such as +400. */
  async readOdds(): Promise<number> {
    const text = await this.app
      .getByText(this.words('', ['odds'], ':\\s*[+-]\\d+'))
      .first()
      .innerText();
    return Number(/[+-]\d+/.exec(text)![0]);
  }

  @step('Click the button that places the bets')
  async place(): Promise<void> {
    await this.app.getByText(this.words('^', ['placeBets'], '$')).click({ timeout: 5_000 });
  }

  /** This message is in an iframe of its own, inside the app's iframe. */
  async showsNoFunds(): Promise<boolean> {
    const texts = await Promise.all(
      this.page.frames().map((frame) =>
        frame
          .locator('body')
          .innerText({ timeout: 1_000 })
          .catch(() => ''),
      ),
    );
    const wanted = this.words('', ['noFunds']);
    return texts.some((text) => /insufficient\s+funds/i.test(text) || wanted.test(text));
  }

  @step('Double-click the button that places the bets')
  async placeTwice(): Promise<void> {
    await this.app.getByText(this.words('^', ['placeBets'], '$')).dblclick({ timeout: 5_000 });
  }

  @step('Close the alert')
  async closeAlert(): Promise<void> {
    // The cross has no name. It is the last item in the title bar.
    const title = this.app.getByText(this.words('^', ['alert', 'warning'], '$'));
    const bar = title.locator('xpath=ancestor-or-self::*[count(*)>0][1]');
    const box = (await this.alert.boundingBox())!;
    const top = (await title.boundingBox())!;
    if (await bar.locator('svg, img').count())
      await bar.locator('svg, img').last().click({ timeout: 5_000 });
    else await this.page.mouse.click(box.x + box.width - 14, top.y + top.height / 2);
    await expect(this.alert).toHaveCount(0, { timeout: 5_000 });
  }

  @step('Remove all bets from the slip')
  async removeAll(): Promise<void> {
    await this.app.getByText(this.words('^', ['removeAll'], '$')).click({ timeout: 5_000 });
  }
}
