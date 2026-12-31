import type { Page } from '@playwright/test';
import { callApi } from './api';
import type { NetworkRecorder } from './network-log';
import type { FeedMarket } from './settlement';

export interface FeedEvent {
  eventId: number;
  /** Start of the event, in milliseconds. */
  eventTimeDate: number;
  channel: string;
  noMoreBets: boolean;
  /** Home and away. Races have none. */
  t1: string | null;
  t2: string | null;
  courseName: string | null;
  markets: FeedMarket[];
  racerList: { Num: number; Name: string; Price: string; Place: string; Show: string }[] | null;
}

/** The next events of a game with all their prices, as the server sends them to the game. */
export async function readFeed(
  page: Page,
  network: NetworkRecorder,
  server: string,
  channel: string,
  count = 12,
): Promise<FeedEvent[]> {
  const address = `${server}/bms-logic/channel/${encodeURIComponent(channel)}/nextEvents/${count}`;
  const { status, body } = await callApi(page, network, address);
  if (status !== 200) throw new Error(`The events of ${channel} answered ${status}`);
  return (body as { eventDetails: FeedEvent[] | null }).eventDetails ?? [];
}

/** The minutes between the events of a list. */
export const gapsOf = (events: FeedEvent[]): number[] =>
  events
    .slice(1)
    .map((event, index) => (event.eventTimeDate - events[index].eventTimeDate) / 60_000);

/** A time as the game shows it, such as 03:05 PM. */
export const shownTime = (time: number, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', timeZone }).format(time);
