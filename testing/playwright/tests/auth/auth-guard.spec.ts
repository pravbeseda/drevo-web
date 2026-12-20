import { expect, test } from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import { LayoutPage } from '../../pages/layout.page';
import { Page } from '@playwright/test';

/** The connection drops for the first request to the address and is back for the next one. */
async function dropFirstRequest(page: Page, url: string): Promise<void> {
    let dropped = false;
    await page.route(url, async route => {
        if (dropped) {
            await route.fallback();
            return;
        }
        dropped = true;
        await route.abort('internetdisconnected');
    });
}

test.describe('Auth guard', () => {
    test.describe('Unauthenticated user', () => {
        test('redirects to /login when accessing protected route', async ({ unauthenticatedPage: page }) => {
            await page.goto('/');

            await expect(page).toHaveURL(/\/login/);
            const returnUrl = new URL(page.url()).searchParams.get('returnUrl');
            expect(returnUrl).toBe('/');
        });

        test('preserves returnUrl in redirect', async ({ unauthenticatedPage: page }) => {
            await page.goto('/articles/5');

            await expect(page).toHaveURL(/\/login/);
            const returnUrl = new URL(page.url()).searchParams.get('returnUrl');
            expect(returnUrl).toBe('/articles/5');
        });
    });

    test.describe('Authenticated user', () => {
        test('allows access to protected route', async ({ authenticatedPage: page }) => {
            await page.goto('/');

            await expect(page).toHaveURL('/');
        });

        test('stays on the page, with no error shown, when the connection drops for a moment', async ({
            authenticatedPage: page,
        }) => {
            await dropFirstRequest(page, '**/api/auth/me');
            await dropFirstRequest(page, '**/api/auth/csrf');
            const sessionConfirmed = page.waitForResponse('**/api/auth/me');

            await page.goto('/');
            await sessionConfirmed;
            await new LayoutPage(page).waitForAuthReady();

            await expect(page).toHaveURL('/');
            await expect(getNotification(page, 'error')).toHaveCount(0);
        });
    });
});
