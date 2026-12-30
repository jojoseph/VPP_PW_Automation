import { test, expect } from '../../src/fixtures/test';
import { pictureName, showProblem, wordsOf } from '../../src/utils/problem-picture';

test('FRAMEWORK_026: a problem is photographed with the wrong items marked', async ({
  page,
}, testInfo) => {
  await page.setContent('<h3>1.91</h3><h3>$2.10</h3><h3>1.50</h3>');
  const prices = page.locator('h3').describe('the prices');
  await showProblem(prices, 'Football: $2.10', ['$2.10']);
  const picture = testInfo.attachments.find(({ name }) => name === `${pictureName}Football: $2.10`);
  expect(picture?.contentType).toBe('image/png');
  expect(picture!.body!.length).toBeGreaterThan(500);
  // The page must look as before, because the test goes on.
  expect(await prices.nth(1).evaluate((item) => item.style.outline)).toBe('');
});

test('FRAMEWORK_027: the words to mark are read from an error', () => {
  expect(wordsOf('- Array []\n+ Array [\n+   "LIVE",\n+   "Over \\"38.5\\"",\n+ ]')).toEqual([
    'LIVE',
    'Over "38.5"',
  ]);
  expect(wordsOf('Expected: "$1.91"\nReceived: "£1.91"')).toEqual(['£1.91']);
  expect(wordsOf("Locator: getByRole('button', { name: 'Place bet' })")).toEqual(['Place bet']);
  expect(wordsOf('Test timeout of 150000ms exceeded.')).toEqual([]);
});
