import { Page } from '@playwright/test';

const CHUNK_URL = /\/chunk-[^/]+\.js$/;

/**
 * Opens `url` and fails the lazy chunk whose source contains `marker` from then on, the way a deploy
 * that removed it does: reload the page to meet the failure.
 *
 * Chunk names are hashes, so the source is the only thing that tells one chunk from another. It is read
 * from the page's own responses: fetching every chunk a second time makes the dev server reset connections.
 */
export async function failChunkContaining(page: Page, marker: string, url: string): Promise<void> {
    const [chunk] = await Promise.all([
        page.waitForResponse(
            async response => CHUNK_URL.test(response.url()) && (await response.text()).includes(marker),
        ),
        page.goto(url),
    ]);

    await page.route(chunk.url(), route => route.abort());
}
