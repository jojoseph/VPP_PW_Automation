import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import { readFrame } from './network-log';

/** A message of the live connection. It is JSON-RPC inside SockJS. */
export interface ServerMessage {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: unknown;
}

export const placeBet = 'BMS.Game.Table.PlaceBet';

const toServer = (message: ServerMessage) =>
  JSON.stringify([JSON.stringify({ jsonrpc: '2.0', ...message })]);
const toGame = (message: ServerMessage) => `a${toServer(message)}`;

/**
 * Stands between the game and its live connection. Tests use it to cause what a player cannot
 * cause by hand, such as a refused bet, a slow answer or a lost connection. Without a rule, every
 * message passes unchanged. Call connect() before the launch.
 */
export class GameServer {
  private game?: WebSocketRoute;
  /** The connection on which the player is signed in. */
  private server?: WebSocketRoute;
  private signIn?: number;
  /** The game sends it with every bet. The server refuses bets without it. */
  private sessionToken?: string;
  private nextId = 900_000;
  private isCut = false;
  private readonly own = new Map<number, (answer: ServerMessage) => void>();
  private readonly held: (() => void)[] = [];
  private readonly asked = new Map<number, string>();
  private refusal?: { method: string; error: unknown };
  private holding?: { method: string; part: 'question' | 'answer' };
  private edit?: (message: ServerMessage) => void;

  constructor(private readonly page: Page) {}

  async connect(): Promise<this> {
    await this.page.routeWebSocket(/\/bms-logic\/websocket\//, (game) => {
      if (this.isCut) return void game.close();
      this.game = game;
      const server = game.connectToServer();
      game.onMessage((data) => this.fromGame(String(data), server));
      server.onMessage((data) => this.fromServer(String(data), game, server));
    });
    return this;
  }

  /** The server refuses these messages from now on, until allow() is called. */
  refuse(method: string, error: unknown): void {
    this.refusal = { method, error };
  }

  allow(): void {
    this.refusal = undefined;
  }

  /** Keeps these messages, or their answers, until release() is called. */
  hold(method: string, part: 'question' | 'answer' = 'answer'): void {
    this.holding = { method, part };
  }

  release(): void {
    this.holding = undefined;
    for (const send of this.held.splice(0)) send();
  }

  /** Changes what the server sends before the game sees it. */
  change(edit?: (message: ServerMessage) => void): void {
    this.edit = edit;
  }

  /** Shows this balance in the game. The balance in the wallet stays the same. */
  showBalance(cents: number): void {
    this.change((message) => {
      const { Balance } = Object(message.result) as {
        Balance?: { Banks: Record<string, { Amount: number | string }> };
      };
      if (!Balance) return;
      for (const [index, bank] of Object.values(Balance.Banks).entries()) {
        bank.Amount = index ? 0 : cents;
      }
    });
  }

  /** Ends the live connection, and refuses new ones until restore() is called. */
  async cut(): Promise<void> {
    this.isCut = true;
    await this.game?.close();
  }

  restore(): void {
    this.isCut = false;
  }

  /**
   * Sends a message as if it came from the game, in the session of the test player. The game does
   * not see it or its answer.
   */
  async ask(method: string, params: unknown = {}): Promise<ServerMessage> {
    await expect.poll(() => !!this.sessionToken, 'The player should be signed in').toBe(true);
    const id = this.nextId++;
    const answer = new Promise<ServerMessage>((resolve, reject) => {
      this.own.set(id, resolve);
      setTimeout(() => reject(new Error(`No answer to ${method} within 20 seconds`)), 20_000);
    });
    // The server refuses this value in other messages.
    const session = method === placeBet ? { BMSSessionToken: this.sessionToken } : {};
    this.server!.send(toServer({ id, method, params: { ...Object(params), ...session } }));
    return answer;
  }

  private fromGame(data: string, server: WebSocketRoute): void {
    const messages = readFrame(data) as ServerMessage[];
    const method = messages.find((message) => message.method)?.method ?? '';
    const id = messages.find((message) => message.id !== undefined)?.id;
    if (id !== undefined) this.asked.set(id, method);
    if (method.endsWith('.Authenticate')) this.signIn = id;
    if (this.refusal?.method === method && id !== undefined) {
      this.game?.send(toGame({ id, error: this.refusal.error }));
    } else if (this.holding?.method === method && this.holding.part === 'question') {
      this.held.push(() => server.send(data));
    } else server.send(data);
  }

  private readToken(message?: ServerMessage): void {
    const { BMSSessionToken } = Object(message?.result) as { BMSSessionToken?: string };
    this.sessionToken = BMSSessionToken ?? this.sessionToken;
  }

  private fromServer(data: string, game: WebSocketRoute, server: WebSocketRoute): void {
    const [message] = readFrame(data) as ServerMessage[];
    const waiting = message?.id === undefined ? undefined : this.own.get(message.id);
    if (waiting) {
      this.own.delete(message.id!);
      this.readToken(message);
      return waiting(message);
    }
    if (message && message.id === this.signIn && message.result) {
      this.server = server;
      this.signIn = undefined;
    }
    this.readToken(message);
    let text = data;
    if (this.edit && message && data.startsWith('a[')) {
      this.edit(message);
      text = toGame(message);
    }
    const method = message?.id === undefined || message.method ? '' : this.asked.get(message.id);
    if (this.holding?.part === 'answer' && this.holding.method === method) {
      this.held.push(() => game.send(text));
    } else game.send(text);
  }
}
