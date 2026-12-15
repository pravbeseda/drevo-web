import { Page } from '@playwright/test';

/**
 * Fails the lazy chunk whose source contains `marker`, the way a deploy that removed it does.
 * Chunk names are hashes, so the source is the only thing that tells one chunk from another.
 */
export async function failChunkContaining(page: Page, marker: string): Promise<void> {
    await page.route('**/chunk-*.js', async route => {
        const response = await route.fetch();
        if ((await response.text()).includes(marker)) {
            await route.abort();
            return;
        }
        await route.fulfill({ response });
    });
}
