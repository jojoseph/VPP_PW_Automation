import type { BrowserContext, Page, Request, WebSocket } from '@playwright/test';
import { BetMoney } from './bet-money';
import { checkParams, findContract, launchValues } from './api-contracts';
import type { LaunchType } from './launch-type';

/** One call that the browser made, as a developer would see it in the Network tab. */
export interface NetworkCall {
  kind: 'HTTP' | 'WebSocket';
  /** What the call is for, if it is known. */
  name?: string;
  about?: string;
  /** GET or POST, or the name of the WebSocket message. */
  method: string;
  /** The address without its parameters. */
  url: string;
  params: Record<string, string>;
  request?: string;
  status?: number;
  statusText?: string;
  response?: string;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  ms?: number;
  /** Milliseconds of each part, as in the Timing tab. */
  timing?: { connect: number; wait: number; download: number };
  /** Characters in the answer. */
  size?: number;
  /** Seconds since the test started. */
  at: number;
  /** Plain reasons why this call may be wrong. */
  problems: string[];
}

export interface NetworkLog {
  calls: NetworkCall[];
  /** Errors in the browser's console. */
  console: string[];
  /** Every address that a page of the test opened. The last one is where it ended. */
  pages: string[];
  /** Calls that were left out, because there were too many. */
  leftOut: number;
}

const bodyLimit = 6_000;
const callLimit = 200;
const slow = 5_000;
const secretName = /token|secret|password|authorization|cookie|session/i;
const uuid = /\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi;

/** Hides tokens, and keeps everything else readable. */
export function hideSecrets(text: string): string {
  return text
    .replace(uuid, '[hidden]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[hidden]')
    .replace(
      /((?:token|secret|password)\w*\\*["']?\s*[=:]\s*\\*["']?)(?!\[hidden)[^\s"'\\&,}\]]+/gi,
      '$1[hidden]',
    );
}

const shorten = (text: string) =>
  text.length > bodyLimit ? `${text.slice(0, bodyLimit)}\n… ${text.length} characters` : text;

function readable(text: string): string {
  try {
    return shorten(hideSecrets(JSON.stringify(JSON.parse(text), null, 2)));
  } catch {
    return shorten(hideSecrets(text));
  }
}

const hideHeaders = (headers: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      secretName.test(name) ? '[hidden]' : hideSecrets(value).slice(0, 500),
    ]),
  );

export function describeAddress(
  address: string,
  launch?: LaunchType,
  launched?: Record<string, string>,
): Pick<NetworkCall, 'name' | 'about' | 'url' | 'params' | 'problems'> {
  const url = new URL(address);
  const contract = findContract(url.pathname, launch);
  const params: Record<string, string> = {};
  const problems = checkParams(url.searchParams, contract, launched);
  for (const [name, value] of url.searchParams) {
    params[name] = secretName.test(name) && value ? '[hidden]' : hideSecrets(value);
  }
  const wrong = /\b(undefined|NaN|\[object)\b/.exec(url.pathname);
  if (wrong) problems.push(`The address contains "${wrong[1]}"`);
  return {
    name: contract?.name,
    about: contract?.about,
    url: hideSecrets(url.origin + url.pathname),
    params,
    problems,
  };
}

/** Reads the messages in a WebSocket frame. The game uses JSON-RPC inside SockJS. */
export function readFrame(
  frame: string,
): { id?: number; method?: string; [key: string]: unknown }[] {
  try {
    const list: unknown = JSON.parse(frame.replace(/^a(?=\[)/, ''));
    return (Array.isArray(list) ? list : [list])
      .map((item: unknown) => (typeof item === 'string' ? JSON.parse(item) : item))
      .filter((item) => !!item && typeof item === 'object');
  } catch {
    return [];
  }
}

/** Records the API calls of a test. Pictures, styles and video are kept only when they fail. */
export class NetworkRecorder {
  readonly log: NetworkLog = { calls: [], console: [], pages: [], leftOut: 0 };
  /** The money of the bets that the test places. */
  readonly money = new BetMoney();
  private readonly start = Date.now();
  private readonly pending = new Set<Promise<void>>();

  private launched: Record<string, string> = {};

  constructor(
    context: BrowserContext,
    private readonly launch?: LaunchType,
  ) {
    context.on('page', (page) => this.watch(page));
    context.on('requestfinished', (request) => this.track(this.finished(request)));
    context.on('requestfailed', (request) => {
      const reason = request.failure()?.errorText ?? 'unknown reason';
      // The browser stops calls itself when a page closes or changes.
      if (reason.includes('ERR_ABORTED')) return;
      this.add({ ...this.describe(request), response: `No answer: ${reason}` }, 'No answer');
    });
  }

  /** Later calls must have the values of this launch URL. */
  expectLaunch(url: URL): void {
    this.launched = launchValues(url);
  }

  /** Adds a call that a test made itself. A wrong answer may be what the test wants. */
  record(call: Omit<NetworkCall, 'kind' | 'at' | 'response'>, response: string): void {
    const at = (Date.now() - this.start - (call.ms ?? 0)) / 1000;
    const failed = call.status! >= 400 && `The server answered ${call.status}`;
    const responseHeaders = hideHeaders(call.responseHeaders ?? {});
    this.add({ ...call, kind: 'HTTP', at, responseHeaders, response: readable(response) }, failed);
  }

  /** Waits for the last answers. */
  async finish(): Promise<NetworkLog> {
    await Promise.race([
      Promise.allSettled(this.pending),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
    this.log.calls.sort((a, b) => a.at - b.at);
    return this.log;
  }

  private watch(page: Page): void {
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const { url, lineNumber } = message.location();
      this.note(message.text() + (url && `\n  at ${url.split(/[?#]/)[0]}:${lineNumber + 1}`));
    });
    page.on('pageerror', (error) => this.note(`Script error: ${error.message}`));
    page.on('websocket', (socket) => this.listen(socket));
    page.on('framenavigated', (frame) => {
      const address = frame.url();
      if (frame !== page.mainFrame() || !address.startsWith('http')) return;
      const { url, params } = describeAddress(address);
      const query = Object.entries(params).map(([name, value]) => `${name}=${value}`);
      this.log.pages.push([url, query.join('&')].filter(Boolean).join('?'));
    });
  }

  private note(text: string): void {
    const clean = shorten(hideSecrets(text));
    if (this.log.console.length < 50 && !this.log.console.includes(clean)) {
      this.log.console.push(clean);
    }
  }

  private track(work: Promise<void>): void {
    const done = work.catch(() => undefined).finally(() => this.pending.delete(done));
    this.pending.add(done);
  }

  private describe(request: Request): NetworkCall {
    const body = request.postData();
    return {
      kind: 'HTTP',
      method: request.method(),
      ...describeAddress(request.url(), this.launch, this.launched),
      request: body ? readable(body) : undefined,
      at: (Date.now() - this.start) / 1000,
    };
  }

  private async finished(request: Request): Promise<void> {
    const call = this.describe(request);
    const response = await request.response();
    if (!response) return;
    const status = response.status();
    const isApi =
      (['xhr', 'fetch'].includes(request.resourceType()) &&
        !/\.(m3u8|ts|mp4|svg)$/.test(call.url)) ||
      call.name === 'Launch check';
    if (!isApi && status < 400) return;
    const timing = request.timing();
    const ms = Math.max(0, Math.round(timing.responseEnd));
    const [text, sent, received] = await Promise.all([
      response.text().catch(() => ''),
      request.allHeaders().catch(() => request.headers()),
      response.allHeaders().catch(() => response.headers()),
    ]);
    const part = (from: number, to: number) => (from < 0 ? 0 : Math.max(0, Math.round(to - from)));
    call.at = Math.max(0, call.at - ms / 1000);
    this.add(
      {
        ...call,
        status,
        statusText: response.statusText(),
        ms,
        timing: {
          connect: part(timing.domainLookupStart, timing.connectEnd),
          wait: part(timing.requestStart, timing.responseStart),
          download: part(timing.responseStart, timing.responseEnd),
        },
        size: text.length,
        requestHeaders: hideHeaders(sent),
        responseHeaders: hideHeaders(received),
        response: text ? readable(text) : undefined,
      },
      status >= 400 && `The server answered ${status} ${response.statusText()}`.trim(),
      ms > slow && `Slow: ${(ms / 1000).toFixed(1)} seconds`,
    );
  }

  private listen(socket: WebSocket): void {
    const { url, params, problems, name, about } = describeAddress(socket.url(), this.launch);
    if (problems.length) {
      const at = (Date.now() - this.start) / 1000;
      this.add({ kind: 'WebSocket', name, about, method: 'Connect', url, params, at, problems });
    }
    const waiting: {
      id: number;
      call: NetworkCall;
      sent: number;
      placed?: ReturnType<BetMoney['place']>;
    }[] = [];
    socket.on('framesent', ({ payload }) => {
      for (const { id, method, ...rest } of readFrame(String(payload))) {
        if (!method) continue;
        const contract = findContract(method);
        const call: NetworkCall = {
          kind: 'WebSocket',
          name: contract?.name,
          about: contract?.about,
          method,
          url,
          params: {},
          request: readable(JSON.stringify(rest.params ?? {})),
          at: (Date.now() - this.start) / 1000,
          problems: [],
        };
        this.add(call);
        const placed = method.endsWith('.PlaceBet') ? this.money.place(rest.params) : undefined;
        if (id !== undefined) waiting.push({ id, call, sent: Date.now(), placed });
      }
    });
    socket.on('framereceived', ({ payload }) => {
      for (const { id, method, result, error } of readFrame(String(payload))) {
        const index = method ? -1 : waiting.findIndex((item) => item.id === id);
        if (index < 0) continue;
        const [{ call, sent, placed }] = waiting.splice(index, 1);
        if (placed) placed(result, error);
        else this.money.read(result);
        call.ms = Date.now() - sent;
        call.response = readable(JSON.stringify(error ?? result ?? null));
        if (error) call.problems.push(`The server answered with an error: ${describeError(error)}`);
        if (call.ms > slow) call.problems.push(`Slow: ${(call.ms / 1000).toFixed(1)} seconds`);
      }
    });
  }

  private add(call: NetworkCall, ...problems: (string | false)[]): void {
    call.problems.push(...problems.filter((item) => item !== false));
    // Calls with a problem are always kept.
    if (this.log.calls.length >= callLimit && !call.problems.length) this.log.leftOut++;
    else this.log.calls.push(call);
  }
}

/** The code, name and explanation of a JSON-RPC error. */
function describeError(error: unknown): string {
  const { code, message, data } = Object(error) as Record<string, unknown>;
  const { description, detailMessage } = Object(data) as Record<string, unknown>;
  return (
    hideSecrets([code, message, detailMessage, description].filter(Boolean).join(', ')) ||
    'no reason given'
  );
}

/** A plain text version, for the Playwright and Allure reports. */
export function describeLog({ calls, console: errors, pages }: NetworkLog): string {
  const wrong = calls.filter((call) => call.problems.length);
  const list = (values: Record<string, string>) =>
    Object.entries(values).map(([name, value]) => `    ${name} = ${value || '(empty)'}`);
  const show = (call: NetworkCall) =>
    [
      `${call.name ? `${call.name}: ` : ''}${call.kind} ${call.method} ${call.url}`,
      `  Result: ${call.status ?? (call.response ? 'answered' : 'no answer seen')}${call.statusText ? ` ${call.statusText}` : ''}${call.ms === undefined ? '' : `, ${call.ms} ms`}`,
      ...call.problems.map((problem) => `  PROBLEM: ${problem}`),
      ...(Object.keys(call.params).length ? ['  Parameters:', ...list(call.params)] : []),
      ...(call.request ? [`  Request: ${call.request}`] : []),
      ...(call.response ? [`  Response: ${call.response}`] : []),
    ].join('\n');
  return [
    `${calls.length} API calls, ${wrong.length} with a possible problem, ${errors.length} console errors`,
    ...(pages.length ? ['PAGES OPENED', ...pages] : []),
    ...(errors.length ? ['CONSOLE ERRORS', ...errors] : []),
    ...(wrong.length ? ['POSSIBLE PROBLEMS', ...wrong.map(show)] : []),
    'ALL CALLS',
    ...calls.map(show),
  ].join('\n\n');
}
