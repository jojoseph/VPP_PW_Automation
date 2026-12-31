import { test, expect } from '../../../src/fixtures/test';
import { covers } from '../../../src/utils/covers';
import { agreed } from '../../../test-data/single-games';

test(
  'RUL_002: the event, the bet and the stake are unchanged after GAME RULES is closed',
  { tag: covers('RUL-AC01', 'positive', 'RUL-002') },
  async ({ game, bets, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('25');
    await bets.leave();
    const before = { slip: await bets.read(), time: await game.chosenTime() };
    await bets.close();
    await help.openRules();
    await help.closeRules();
    await expect(help.rules).toBeHidden();
    await bets.open();
    expect({ slip: await bets.read(), time: await game.chosenTime() }).toEqual(before);
  },
);

test(
  'GUI_015: HOW TO PLAY does not change the bets on the slip',
  { tag: covers('GUI-AC02', 'positive', 'GUI-015') },
  async ({ game, bets, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.enterStakes('1');
    const before = await bets.read();
    await bets.close();
    // This test reads the notice itself, so the helper that closes it must stop.
    await game.keepNotices();
    await help.openGuide();
    await help.closeNotice();
    await expect(help.notice).toBeHidden();
    if (await help.tip.isVisible()) await help.closeTip(1);
    await bets.open();
    expect(await bets.read()).toEqual(before);
    await game.placeAndConfirm();
  },
);

/** What GAME RULES must explain. Each line is one topic with words that must be there. */
const topics = [
  { id: 'RUL_008', about: 'how the result is made', cases: ['RUL-008'], words: [/random/i] },
  {
    id: 'RUL_010',
    about: 'settlement, payout and cancelled events',
    cases: ['RUL-010'],
    words: [/settle/i, /pay(?:out|s|ment)/i, /void|cancel/i, /push|refund|returned/i],
  },
  {
    id: 'LIM_018',
    about: 'the limits of an event and faults',
    cases: ['LIM-018'],
    words: [
      new RegExp(`${agreed.scheduleMinutes} minutes`, 'i'),
      /\$10,000/,
      /\$520,000/,
      /malfunction voids all pays and plays/i,
    ],
  },
  {
    id: 'RUL_009',
    about: 'every market of the event cards',
    cases: ['RUL-009'],
    words: [
      /spread/i,
      /money line/i,
      /total points/i,
      /total points group/i,
      /winning margin/i,
      /first period/i,
      /correct score/i,
      /match result/i,
      /both teams/i,
      /double chance/i,
      /same game parlay/i,
      /exacta/i,
      /trifecta/i,
      /\bshow\b/i,
    ],
  },
];
for (const { id, about, cases, words } of topics) {
  test(
    `${id}: GAME RULES explain ${about}`,
    { tag: covers(id === 'LIM_018' ? 'LIM-AC02' : 'RUL-AC02', 'positive', ...cases) },
    async ({ game, help, launchUrl }) => {
      await game.launchAndReadConfig(launchUrl);
      await help.openRules();
      const text = await help.rules.innerText();
      const missing = words.filter((word) => !word.test(text)).map((word) => word.source);
      expect(missing, 'Words that GAME RULES do not have').toEqual([]);
    },
  );
}

test(
  'BRD_002: GAME RULES and the game do not name a supplier',
  { tag: covers('BRD-AC01', 'negative', 'BRD-002') },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const texts = await game.readTexts();
    await help.openRules();
    texts.push(...(await help.rules.innerText()).split('\n'));
    const named = texts.filter((text) => /inspired|pariplay|virgo|openbet|\bNYX\b/i.test(text));
    expect(
      named.map((text) => text.slice(0, 160)),
      'Lines with a supplier',
    ).toEqual([]);
  },
);
