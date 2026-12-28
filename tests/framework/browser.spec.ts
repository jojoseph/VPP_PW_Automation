import { test, expect } from '@playwright/test';

test('FRAMEWORK_001: the browser can display a page', async ({ page }) => {
  await page.setContent('<h1>Framework ready</h1>');
  await expect(page.getByRole('heading', { name: 'Framework ready' })).toBeVisible();
});
