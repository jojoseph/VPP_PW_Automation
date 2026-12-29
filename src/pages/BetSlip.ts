import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';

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

  constructor(private readonly page: Page) {
    this.app = page.frameLocator('#appIframe');
    this.stakes = this.app.locator('[id^="stakeInput_"]');
    this.closedMessage = this.app.locator('#overlayText');
    this.alert = this.app.getByText(/^(The maximum number of bets|One or more bets)/);
    this.totalStake = this.app.locator('#total_stake_value');
    this.totalReturns = this.app.locator('#total_returns_value');
    this.odds = this.app
      .locator('#gameCard')
      .getByText(/^[+-]\d{3,}$/)
      .filter({ visible: true });
    this.tab = this.app.getByText('Slip', { exact: true }).locator('..');
  }

  /** Opens the earliest event that takes bets, so that bets settle soon. */
  async openEarliestEvent(skip = 0): Promise<void> {
    const events = this.app.locator('[id^="gameEventTab_"]');
    await expect(events.first()).toBeVisible();
    await this.page.waitForTimeout(1000); // The message appears after the event.
    if (!skip && !(await this.closedMessage.count())) return;
    // Matchday has only three events.
    const last = (await events.count()) - 1;
    await events.nth(Math.min(Math.max(1, skip), last)).click({ timeout: 5_000 });
    await expect(this.closedMessage).toHaveCount(0, { timeout: 10_000 });
  }

  /** Adds random selections and waits until the slip counts them. */
  async addRandom(amount: number): Promise<void> {
    await expect(this.odds.first()).toBeVisible({ timeout: 15_000 });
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
    }
    // In Matchday, prices from two matches also add an accumulator, so there can be more.
    expect(await this.stakes.count(), 'Bets on the slip').toBeGreaterThanOrEqual(amount);
  }

  /** Clicks one more price without expecting it to fit. Selected prices must not be clicked again. */
  async addAt(index: number): Promise<void> {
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
    return stakes;
  }

  /** Shows the placed bets that are not settled yet, and returns their stakes. */
  async readOpenBets(): Promise<number[]> {
    await this.app.locator('#placed_bets_tab').click({ timeout: 5_000 });
    const rows = this.app.getByText(/^Stake:\s*$/).locator('..');
    return (await rows.allInnerTexts()).map((text) => Number(text.replace(/[^\d.]/g, '')));
  }

  async showSlip(): Promise<void> {
    await this.app.locator('#open_bets_tab').click({ timeout: 5_000 });
  }

  /** Price of the first bet on the slip, such as +400. */
  async readOdds(): Promise<number> {
    const text = await this.app
      .getByText(/Odds:\s*[+-]\d+/)
      .first()
      .innerText();
    return Number(/[+-]\d+/.exec(text)![0]);
  }

  async place(): Promise<void> {
    await this.app.getByText('Place Bets', { exact: true }).click({ timeout: 5_000 });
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
    return texts.some((text) => /insufficient\s+funds/i.test(text));
  }

  async placeTwice(): Promise<void> {
    await this.app.getByText('Place Bets', { exact: true }).dblclick({ timeout: 5_000 });
  }

  async closeAlert(): Promise<void> {
    // The cross has no name. It is the last item in the title bar.
    const title = this.app.getByText(/^(Alert|Warning)$/);
    const bar = title.locator('xpath=ancestor-or-self::*[count(*)>0][1]');
    const box = (await this.alert.boundingBox())!;
    const top = (await title.boundingBox())!;
    if (await bar.locator('svg, img').count())
      await bar.locator('svg, img').last().click({ timeout: 5_000 });
    else await this.page.mouse.click(box.x + box.width - 14, top.y + top.height / 2);
    await expect(this.alert).toHaveCount(0, { timeout: 5_000 });
  }

  async removeAll(): Promise<void> {
    await this.app.getByText('Remove All', { exact: true }).click({ timeout: 5_000 });
  }
}
