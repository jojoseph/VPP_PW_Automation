import { expect, type Locator, type Page } from '@playwright/test';
import type { Player } from '../../test-data/player';
import { step } from '../utils/step';

/** The behaviour proxy page: manages test players and creates launch URLs. */
export class LauncherPage {
  constructor(private readonly page: Page) {}

  @step('Open the launch page {0}')
  async open(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
  }

  /** Adds the player only if it is not already listed. */
  @step(
    ({ id, currency, jurisdiction }: Player) =>
      `Choose List players and find ${id}. If it is missing, add it with currency ${currency} and jurisdiction ${jurisdiction}`,
  )
  async ensurePlayer(player: Player): Promise<void> {
    await this.listPlayers();
    if (await this.playerRow(player.id).count()) return;

    await this.field('Id:').fill(player.id);
    await this.field('Currency:').fill(player.currency);
    await this.field('Jurisdiction:').fill(player.jurisdiction);
    await this.button('Add').click();

    // Keep listing until the server shows the new player.
    await expect(async () => {
      await this.listPlayers();
      expect(await this.playerRow(player.id).count()).toBe(1);
    }).toPass({ timeout: 15_000 });
  }

  /** Every call creates a new, single-use launch URL. The language cannot be changed in it later. */
  @step(
    'In the row of player {0}, choose Launch. Clear the wrapper box, enter the locale {1} and choose Generate Launch URL',
  )
  async createLaunchUrl(playerId: string, language: string): Promise<URL> {
    await this.button('Launch', this.playerRow(playerId)).click();
    await this.page.getByLabel(/wrapper/i).uncheck();
    await this.page.locator('[name="localeCode"], #localeCode').fill(language);
    await this.button('Generate Launch URL').click();

    const link = this.page.locator('a[href*="launchToken="]');
    await link.waitFor();
    return new URL((await link.getAttribute('href')) ?? '');
  }

  private async listPlayers(): Promise<void> {
    const response = this.page.waitForResponse(
      (r) => r.url().endsWith('/admin/players') && r.request().method() === 'GET',
    );
    await this.button('List players').click();
    await (await response).finished();
    await this.page.getByRole('columnheader', { name: 'Actions' }).waitFor();
  }

  private playerRow(id: string): Locator {
    return this.page
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: id, exact: true }) });
  }

  private field(name: string): Locator {
    return this.page.getByRole('textbox', { name, exact: true });
  }

  private button(name: string, parent: Page | Locator = this.page): Locator {
    return parent.getByRole('button', { name, exact: true });
  }
}
