import { expect, type Locator } from '@playwright/test';

/** Whether one of the items is on the screen. They may be in different frames, unlike with or(). */
export async function anyVisible(...items: Locator[]): Promise<boolean> {
  return (await Promise.all(items.map((item) => item.isVisible()))).includes(true);
}

/** Waits until one of the items is on the screen. */
export async function expectAnyVisible(
  what: string,
  items: Locator[],
  timeout?: number,
): Promise<void> {
  await expect
    .poll(() => anyVisible(...items), { message: `${what} should be shown`, timeout })
    .toBe(true);
}
