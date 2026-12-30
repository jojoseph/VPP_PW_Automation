import { test, expect } from '@playwright/test';
import wording from '../../test-data/wording.json' with { type: 'json' };
import {
  amountProblem,
  chosenLanguages,
  languages,
  phrase,
  readAmount,
} from '../../src/utils/language';
import { findCutText, findEnglish, findTechnical } from '../../src/utils/screen-text';

test('FRAMEWORK_018: languages are chosen from the list, and each has its words', () => {
  expect(chosenLanguages('')).toEqual([]);
  expect(chosenLanguages('es-ES, el-GR,es-ES')).toEqual(['es-ES', 'el-GR']);
  expect(() => chosenLanguages('xx-XX')).toThrow('Unknown language: xx-XX');
  for (const { code } of languages) {
    expect(Object.keys(wording.multi), code).toContain(code);
    expect(Object.keys(wording.single), code).toContain(code);
  }
});

test('FRAMEWORK_019: a text is found in the language or in English', () => {
  const button = new RegExp(`^${phrase('multi', 'placeBets', 'es-ES')}$`);
  expect('Place Bets').toMatch(button);
  expect(wording.multi['es-ES'].placeBets).toMatch(button);
  const limits = new RegExp(phrase('multi', 'stakeLimits', 'en-GB'));
  expect(
    'One or more bets stake are not valid. Min stake: £0.10, Max stake: £100.00. Please fix this before placing your bets.',
  ).toMatch(limits);
});

test('FRAMEWORK_020: amounts are read and checked in every format', () => {
  expect(['£1,234.50', '1.234,50 €', 'US$2,000.91', '83,60', '$5'].map(readAmount)).toEqual([
    1234.5, 1234.5, 2000.91, 83.6, 5,
  ]);
  expect(amountProblem('£83.60', 'en-GB', 'GBP')).toBe('');
  expect(amountProblem('83,60£', 'el-GR', 'GBP')).toBe('');
  expect(amountProblem('83,60', 'es-ES', 'GBP')).toContain('currency');
  expect(amountProblem('83.60 £', 'es-ES', 'GBP')).toContain('decimal sign');
});

test('FRAMEWORK_021: English, technical and cut text is found', async ({ page }) => {
  expect(findEnglish(['EN VIVO', 'LIVE', 'Over 38.5', 'Chiefs'], 'multi', 'es-ES')).toEqual([
    'LIVE',
    'Over 38.5',
  ]);
  expect(findEnglish(['BASKETBALL'], 'multi', 'fr-CA')).toEqual([]);
  expect(findEnglish(['TO WIN: US$0.19', 'Jets +3.5'], 'single', 'es-ES')).toEqual([
    'TO WIN: US$0.19',
  ]);
  expect(
    findTechnical(['Slip', 'bet-slip.title', 'Win {0}', 'undefined', 'BET_SLIP', '31+', 'Dec 30']),
  ).toEqual(['bet-slip.title', 'Win {0}', 'undefined', 'BET_SLIP']);

  await page.setContent(`<div style="position:relative;width:300px;height:30px">
    <b>Short</b><b style="position:absolute;left:150px">Covered</b>
    <button id="help" style="position:absolute;left:160px">?</button></div>
    <p style="width:40px;overflow:hidden;white-space:nowrap">A long text that is cut</p>`);
  expect(await findCutText(page.locator('body'), '#help')).toEqual([
    '"Covered" is covered by a button',
    '"A long text that is cut" is cut off',
  ]);
});
