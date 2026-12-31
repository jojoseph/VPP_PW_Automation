import { test, expect } from '../../../src/fixtures/test';
import { callApi } from '../../../src/utils/api';
import { covers } from '../../../src/utils/covers';
import { readFeed, type FeedEvent } from '../../../src/utils/event-feed';
import { placeBet, type GameServer } from '../../../src/utils/game-server';
import { hideSecrets } from '../../../src/utils/network-log';
import { gameOf } from '../../../test-data/single-games';

/** A correct bet of $1.00 on the home team, as the game sends it. The changes make it wrong. */
function betOn(event: FeedEvent, stake: unknown = 100, selection: object = {}): object {
  const market = event.markets[0];
  const code = Number(market._id.split('_')[0]);
  return {
    Selection: [
      {
        Channel: event.channel,
        EventId: event.eventId,
        EventTime: event.eventTimeDate,
        MarketId: market._id,
        CampaignId: 0,
        ExternalRefId: '',
        OpaqueData: JSON.stringify({
          teams: `${event.t1} vs ${event.t2}`,
          selection: market.selection,
          fullLabel: market.selection,
          code,
          marketCode: code,
          uniqueId: crypto.randomUUID(),
          betType: '',
          isEachWay: false,
          eachWayRatio: null,
        }),
        ...selection,
      },
    ],
    Stake: stake,
    Type: 'SINGLE',
    PromoId: 'real_bet',
    uniqueId: crypto.randomUUID(),
    Multiplier: 1,
    NumberOfConsecutiveBets: 1,
  };
}
const readBalance = async (server: GameServer) => {
  const { result } = await server.ask('BMS.Lifecycle.GetState');
  const { Balance } = result as { Balance: { Banks: Record<string, { Amount: number }> } };
  return Object.values(Balance.Banks).reduce((sum, bank) => sum + Number(bank.Amount), 0);
};
const internals = /exception|stack|at (?:com|java|org)\.|\.java:\d+|sql/i;

test(
  'API_019: the server refuses wrong bets, takes no money and shows no program details',
  { tag: [...covers('API-AC01', 'negative', 'API-007', 'SEC-001'), '@api'] },
  async ({ page, server, game, network, launchUrl }) => {
    const { config, server: address } = await game.launchAndReadConfig(launchUrl);
    const id = await game.openGame(gameOf('NFL').tile);
    const event = (await readFeed(page, network, address, id))[4];
    const past = { EventId: event.eventId - 20, EventTime: event.eventTimeDate - 3_600_000 };
    const wrong: Record<string, object[]> = {
      'stake 0': [betOn(event, 0)],
      'stake -1.00': [betOn(event, -100)],
      'text as stake': [betOn(event, 'abc')],
      'stake above the limit': [betOn(event, Number(config.maxStake) + 100)],
      'unknown event': [betOn(event, 100, { EventId: 1 })],
      'unknown market': [betOn(event, 100, { MarketId: '999_1' })],
      'finished event': [betOn(event, 100, past)],
      'no bet at all': [],
    };
    const before = await readBalance(server);
    for (const [name, bets] of Object.entries(wrong)) {
      await test.step(`Send a bet with ${name}`, async () => {
        const { error } = await server.ask(placeBet, { Bets: bets });
        const text = hideSecrets(JSON.stringify(error ?? null)).slice(0, 300);
        expect.soft(error, `${name}: the server should refuse it`).toBeTruthy();
        // Such an answer would be about the session, and say nothing about the bet.
        expect(text, `${name}: the reason`).not.toContain('INVALID_SESSION_TOKEN');
        expect.soft(text, `${name}: details of the program in the answer`).not.toMatch(internals);
      });
    }
    expect(await readBalance(server), 'The balance in cents').toBe(before);
  },
);

test(
  'API_020: the same bet sent twice is taken once',
  { tag: [...covers('API-AC01', 'negative', 'API-008'), '@api'] },
  async ({ page, server, game, network, launchUrl }) => {
    const { server: address } = await game.launchAndReadConfig(launchUrl);
    const id = await game.openGame(gameOf('NFL').tile);
    const event = (await readFeed(page, network, address, id))[4];
    const before = await readBalance(server);
    const bet = betOn(event);
    const first = await server.ask(placeBet, { Bets: [bet] });
    expect(first.error, 'The first bet').toBeUndefined();
    await server.ask(placeBet, { Bets: [bet] });
    expect(before - (await readBalance(server)), 'Cents that were taken').toBe(100);
  },
);

test(
  'API_021: the server uses its own price, also when the game sends another one',
  { tag: [...covers('API-AC01', 'negative', 'API-009'), '@api'] },
  async ({ page, server, game, network, launchUrl }) => {
    const { server: address } = await game.launchAndReadConfig(launchUrl);
    const id = await game.openGame(gameOf('NFL').tile);
    const event = (await readFeed(page, network, address, id))[4];
    const changed = betOn(event, 100, { Price: '999.0', Odds: '999.0' });
    const { error } = await server.ask(placeBet, { Bets: [changed] });
    expect(JSON.stringify(error ?? '')).not.toContain('INVALID_SESSION_TOKEN');
    const prices = network.money.rows.filter((row) => row.price).map((row) => Number(row.price));
    expect(prices.filter((price) => price !== Number(event.markets[0].price))).toEqual([]);
    if (!error) expect(prices.length, 'Bets with a price').toBeGreaterThan(0);
  },
);

/** Values of the configuration call that must not be left out. */
test(
  'API_022: a configuration call with a missing value is refused, or uses a default',
  { tag: [...covers('API-AC01', 'negative', 'API-003'), '@api'] },
  async ({ page, game, network, launchUrl }) => {
    const asked = page.waitForRequest(/\/embed\/v1\/config/);
    await game.launchAndReadConfig(launchUrl);
    const address = (await asked).url();
    for (const name of [
      'currencyCode',
      'lang',
      'brandId',
      'secureToken',
      'igpId',
      'igpEndpointId',
    ]) {
      const url = new URL(address);
      url.searchParams.delete(name);
      const { status, body } = await callApi(page, network, url.href);
      const text = typeof body === 'string' ? body : JSON.stringify(body);
      expect.soft(status, `Without ${name}`).not.toBeGreaterThanOrEqual(500);
      expect.soft(text, `Without ${name}: details of the program`).not.toMatch(internals);
      if (name === 'secureToken') {
        expect.soft(status, 'Without a token the call should be refused').toBeGreaterThan(399);
      }
    }
  },
);

test(
  'API_023: an event call with wrong values gets a clear answer',
  { tag: [...covers('API-AC01', 'negative', 'API-005'), '@api'] },
  async ({ page, game, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const channel = 'VPP_AmericanFootball_NFL';
    for (const path of [
      'VPP_DoesNotExist/nextEvents/5',
      `${channel}/nextEvents/0`,
      `${channel}/nextEvents/-1`,
      `${channel}/nextEvents/abc`,
      `${channel}/nextEvents/10000`,
    ]) {
      const address = `${server}/bms-logic/channel/${path}`;
      const { status, body } = await callApi(page, network, address);
      const text = typeof body === 'string' ? body : JSON.stringify(body);
      expect.soft(status, path).toBeLessThan(500);
      expect.soft(text.slice(0, 2_000), `${path}: details of the program`).not.toMatch(internals);
      const events = (body as { eventDetails?: unknown[] | null } | null)?.eventDetails ?? [];
      expect.soft(events.length, `${path}: number of events`).toBeLessThan(1_000);
    }
  },
);

test(
  'API_024: the history call returns the bets of the player, as the screen shows them',
  { tag: [...covers('API-AC01', 'positive', 'API-010'), '@api'] },
  async ({ page, game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const answer = page.waitForResponse(
      (response) => /\/bet-history/.test(response.url()) && /mode=bet_history/.test(response.url()),
    );
    await history.open();
    const response = await answer;
    expect(response.status()).toBe(200);
    const player = new URL(response.url()).searchParams.get('playerUid')!;
    expect(player, 'The player of the call').toMatch(/^~JoBet/);
    const text = await response.text();
    const bets = await history.read();
    for (const bet of bets.slice(0, 5)) {
      expect(text.toLowerCase()).toContain(bet.selection.replace(/^\d+\. /, '').toLowerCase());
    }
  },
);

test(
  'API_025: the history call does not return the bets of another player',
  { tag: [...covers('API-AC01', 'negative', 'API-011', 'HIS-009'), '@api'] },
  async ({ page, game, network, launchUrl }) => {
    const asked = page.waitForRequest(
      (request) => /\/bet-history\?.*playerUid=~|playerUid=%7E/.test(request.url()),
      { timeout: 60_000 },
    );
    await game.launchAndReadConfig(launchUrl);
    const request = await asked;
    const url = new URL(request.url());
    const own = url.searchParams.get('playerUid')!;
    // Another test player of this project, never a real one.
    const other = own.includes('JoBet1233@')
      ? own.replace('JoBet1233@', 'JoBet1232@')
      : own.replace(/~[^@]+@/, '~JoBet1233@');
    url.searchParams.set('playerUid', other);
    // The player stays signed in as themselves, and only asks for the bets of the other one.
    const { authorization } = await request.allHeaders();
    const ask = (address: string) => callApi(page, network, address, 'GET', { authorization });
    const mine = await ask(request.url());
    expect(mine.status, 'The same call for the own bets').toBe(200);
    const { status, body } = await test.step(`Ask for the bets of ${other}`, () => ask(url.href));
    // Bets that the player has as well could mean that the server ignored the other name.
    const idsOf = (answer: unknown) =>
      Array.isArray(answer)
        ? answer.map((bet: { eventMarket: { id: number } }) => bet.eventMarket.id)
        : [];
    const others = idsOf(body).filter((id) => !idsOf(mine.body).includes(id));
    expect(others.length, `Bets of ${other} that the server sent (status ${status})`).toBe(0);
  },
);

test(
  'API_026: messages without a valid session are refused without player data',
  { tag: [...covers('API-AC01', 'negative', 'API-013', 'SEC-002'), '@api'] },
  async ({ page, game, launchUrl }) => {
    const opened = page.waitForEvent('websocket', (socket) =>
      /\/bms-logic\/websocket\//.test(socket.url()),
    );
    await game.launchAndReadConfig(launchUrl);
    const address = new URL((await opened).url());
    for (const [name] of address.searchParams) {
      if (/token|session/i.test(name)) address.searchParams.set(name, 'wrong');
    }
    const { isOpen, answers } =
      await test.step('Send GetState and PlaceBet on a new connection', () =>
        page.evaluate(
          ({ url, methods }) =>
            new Promise<{ isOpen: boolean; answers: string[] }>((resolve) => {
              const found: string[] = [];
              let isOpen = false;
              const socket = new WebSocket(url);
              socket.onmessage = ({ data }) => {
                if (data === 'o') {
                  isOpen = true;
                  methods.forEach((method, id) =>
                    socket.send(
                      JSON.stringify([
                        JSON.stringify({ jsonrpc: '2.0', id, method, params: { Bets: [] } }),
                      ]),
                    ),
                  );
                } else if (/"id/.test(data.replaceAll('\\', ''))) found.push(String(data));
              };
              setTimeout(() => resolve({ isOpen, answers: found }), 5_000);
            }),
          {
            url: address.href.replace(/\/[^/]+\/[^/]+\/websocket/, `/000/${Date.now()}/websocket`),
            methods: ['BMS.Lifecycle.GetState', placeBet],
          },
        ));
    expect(isOpen, 'The new connection was opened').toBe(true);
    const data = answers.map((text) => text.replaceAll('\\', '')).join('\n');
    expect(data, 'Answers without a session').not.toMatch(/"Balance"|"OpenBets"|playerUID":"~/);
  },
);

test(
  'API_027: no token is written to the console or to the page',
  { tag: [...covers('SEC-AC01', 'negative', 'SEC-004'), '@api'] },
  async ({ page, game, launchUrl }) => {
    const messages: string[] = [];
    page.on('console', (message) => messages.push(message.text()));
    const session = launchUrl.searchParams.get('sessionid')!;
    await game.launchAndReadConfig(launchUrl);
    await game.openTile(1);
    // The token itself must not be in the report, so only the number of places is shown.
    expect(messages.filter((text) => text.includes(session)).length, 'Console lines').toBe(0);
    const text = (await game.readTexts()).join(' ');
    expect(text.includes(session), 'The session on the screen').toBe(false);
  },
);

test(
  'API_028: every call, video and live connection is secure',
  { tag: [...covers('SEC-AC01', 'negative', 'SEC-006'), '@api'] },
  async ({ page, game, launchUrl }) => {
    const insecure = new Set<string>();
    const check = (address: string) => {
      const { protocol, origin } = new URL(address);
      if (['http:', 'ws:'].includes(protocol)) insecure.add(origin);
    };
    page.on('request', (request) => check(request.url()));
    page.on('websocket', (socket) => check(socket.url()));
    await game.launchAndReadConfig(launchUrl);
    for (let index = 0; index < (await game.tiles.count()); index++) await game.openTile(index);
    expect([...insecure], 'Addresses without https or wss').toEqual([]);
  },
);

test(
  'API_029: the game says which pages may show it in a frame',
  { tag: [...covers('SEC-AC01', 'negative', 'SEC-007'), '@api'] },
  async ({ page, game, launchUrl }) => {
    const answers: Record<string, string>[] = [];
    page.on('response', async (response) => {
      if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
        answers.push(response.headers());
      }
    });
    await game.launchAndReadConfig(launchUrl);
    const headers = answers.at(-1) ?? {};
    const rule = `${headers['content-security-policy'] ?? ''} ${headers['x-frame-options'] ?? ''}`;
    expect(rule, 'content-security-policy or x-frame-options').toMatch(
      /frame-ancestors|deny|sameorigin/i,
    );
  },
);

test(
  'API_030: the calls before an event starts do not hold its result',
  { tag: [...covers('SEC-AC01', 'negative', 'SEC-003'), '@api'] },
  async ({ page, game, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const id = await game.openGame(gameOf('Soccer').tile);
    const coming = (await readFeed(page, network, server, id)).filter(
      (event) => event.eventTimeDate > Date.now() + 10_000,
    );
    expect(coming.length).toBeGreaterThan(0);
    const filled = coming.flatMap((event) =>
      Object.entries(event)
        .filter(([name, value]) => /result|score|winner/i.test(name) && value)
        .map(([name, value]) => `${event.eventId} ${name}: ${JSON.stringify(value)}`),
    );
    expect(filled, 'Results of coming events').toEqual([]);
  },
);
