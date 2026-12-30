import type { LaunchType } from './launch-type';

/** What is known about a call that the games make. Used to name missing and wrong parameters. */
export interface ApiContract {
  name: string;
  about: string;
  /** The path of an address, or the name of a WebSocket message. */
  match: RegExp;
  launch?: LaunchType;
  /** The server refuses the call without these. */
  required?: string[];
  mayBeEmpty?: string[];
  /** These must have the values of the launch URL. */
  likeLaunch?: string[];
}

export const contracts: ApiContract[] = [
  {
    name: 'Launch check',
    about: 'Checks the launch URL and starts the session',
    match: /\/facade$/,
    launch: 'multi',
    required: ['launchToken', 'gameId', 'currencyCode'],
  },
  {
    name: 'Launch check',
    about: 'Checks the launch URL and starts the session',
    match: /\/facade$/,
    launch: 'single',
    required: ['sessionid', 'gameid', 'nogsoperatorid', 'currency'],
  },
  {
    name: 'Game configuration',
    about: 'Loads the games, stakes and limits for this player',
    match: /\/embed\/v1\/config$/,
    required: ['currencyCode', 'lang', 'brandId', 'secureToken', 'igpId', 'igpEndpointId'],
    likeLaunch: ['currencyCode', 'localeCode', 'lang', 'brandId', 'channelType', 'subCategory'],
  },
  {
    name: 'Events of a game',
    about: 'Loads the next events and prices of one game',
    match: /\/channel\/[^/]+\/nextEvents\/[^/]+$/,
    mayBeEmpty: ['eventId'],
  },
  {
    name: 'Next events',
    about: 'Loads the times on the tiles',
    match: /\/bms-logic\/nextEvents\/[^/]+$/,
  },
  {
    name: 'Bet history',
    about: 'Loads the bets that the player placed',
    match: /\/bet-history$/,
    required: ['playerUid'],
    mayBeEmpty: ['eventTimeCursorId', 'channel'],
  },
  {
    name: 'Players',
    about: 'Lists or adds test players',
    match: /\/(admin|wallet)\/players(\/|$)/,
  },
  {
    name: 'New session',
    about: 'Creates a session for the test player',
    match: /\/wallet\/tokens\/player\//,
  },
  {
    name: 'New launch URL',
    about: 'Creates the launch URL',
    match: /\/(launch|nyxStubWebapp\/generateUrl)$/,
  },
  { name: 'Live connection', about: 'Opens the WebSocket', match: /\/bms-logic\/websocket\// },
  { name: 'Video', about: 'Loads a recorded video', match: /\.(m3u8|mp4|ts|webm)$/ },
  { name: 'Sign in', about: 'Signs the player in', match: /^BMS\.Lifecycle\.Authenticate$/ },
  {
    name: 'Balance and state',
    about: 'Loads the balance and open bets',
    match: /^BMS\.Lifecycle\.GetState$/,
  },
  { name: 'Place bet', about: 'Sends the bets on the slip', match: /\.PlaceBet$/ },
];

export function findContract(text: string, launch?: LaunchType): ApiContract | undefined {
  return contracts.find(
    (item) => item.match.test(text) && (!item.launch || !launch || item.launch === launch),
  );
}

/** The values of a launch URL, by the names that the configuration call uses for them. */
export function launchValues({ searchParams }: URL): Record<string, string> {
  const read = (...names: string[]) =>
    names.map((name) => searchParams.get(name)).find((value) => value);
  const language = read('language');
  const values = {
    currencyCode: read('currencyCode', 'currency'),
    localeCode: language,
    lang: language,
    brandId: read('nogsoperatorid'),
    channelType: read('channel', 'device'),
    subCategory: read('gameId', 'gameid'),
  };
  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, string] => !!entry[1]),
  );
}

/** Plain reasons why the parameters of a call may be wrong. */
export function checkParams(
  params: URLSearchParams,
  contract?: ApiContract,
  launched: Record<string, string> = {},
): string[] {
  const problems: string[] = [];
  for (const name of contract?.required ?? []) {
    if (!params.has(name)) problems.push(`The parameter "${name}" is missing`);
  }
  for (const [name, value] of params) {
    if (!value && !contract?.mayBeEmpty?.includes(name)) {
      problems.push(`The parameter "${name}" is empty`);
    }
    if (/^(undefined|null|NaN)$/.test(value)) problems.push(`The parameter "${name}" is ${value}`);
  }
  for (const name of contract?.likeLaunch ?? []) {
    const [sent, wanted] = [params.get(name), launched[name]];
    if (sent && wanted && sent !== wanted) {
      problems.push(`The parameter "${name}" is ${sent}, but the launch URL has ${wanted}`);
    }
  }
  return problems;
}
