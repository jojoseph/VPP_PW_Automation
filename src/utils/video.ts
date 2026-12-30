import type { Page } from '@playwright/test';

/** Streaming is live. Canned Contents are recordings with a fixed length. */
export type VideoKind = 'Streaming' | 'Canned Contents' | 'Not found';

/** Looks at the video that is shown now, in any frame of the page. */
export async function readVideo(page: Page, timeout = 8_000): Promise<VideoKind> {
  const end = Date.now() + timeout;
  do {
    const kinds = await Promise.all(
      page.frames().map((frame) =>
        frame
          .evaluate(() => {
            const shown = [...document.querySelectorAll('video')]
              .filter((video) => video.clientWidth > 100)
              .sort((a, b) => b.clientWidth - a.clientWidth);
            for (const video of shown) {
              const { srcObject, duration } = video;
              if (srcObject instanceof MediaStream || duration === Infinity) return 'Streaming';
              if (duration > 0) return 'Canned Contents';
            }
            return undefined;
          })
          .catch(() => undefined),
      ),
    );
    const found = kinds.find((kind) => kind);
    if (found) return found;
    await page.waitForTimeout(500);
  } while (Date.now() < end);
  return 'Not found';
}
