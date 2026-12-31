import type { APIResponse, Page } from '@playwright/test';
import { describeAddress, type NetworkRecorder } from './network-log';

/** Calls a service directly, and records the call like those of the browser. */
export async function callApi(
  page: Page,
  network: NetworkRecorder,
  address: string,
  method = 'GET',
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; ms: number }> {
  const start = Date.now();
  const response: APIResponse = await page.request.fetch(address, { method, headers });
  const ms = Date.now() - start;
  const text = await response.text();
  network.record(
    {
      ...describeAddress(address),
      method,
      status: response.status(),
      statusText: response.statusText(),
      size: text.length,
      responseHeaders: response.headers(),
      ms,
    },
    text,
  );
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not every answer is JSON.
  }
  return { status: response.status(), body, ms };
}
