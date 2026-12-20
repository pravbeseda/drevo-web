import { expect, mockLogoutError, test } from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import { LayoutPage } from '../../pages/layout.page';

test.describe('Logout', () => {
    let layout: LayoutPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        layout = new LayoutPage(page);
        await page.goto('/');
        await layout.waitForReady();
    });

    test('redirects to /login after successful logout', async ({ authenticatedPage: page }) => {
        await layout.clickLogout();

        await expect(page).toHaveURL('/login');
    });

    test('redirects to /login even when logout request fails', async ({ authenticatedPage: page }) => {
        await mockLogoutError(page);
        await layout.clickLogout();

        await expect(page).toHaveURL('/login');
    });

    test('says so when the connection drops before the logout can be sent', async ({ authenticatedPage: page }) => {
        let dropConnection = (): void => undefined;
        const connectionDropped = new Promise<void>(resolve => (dropConnection = resolve));
        await page.route('**/api/auth/csrf', async route => {
            await connectionDropped;
            await route.abort('internetdisconnected');
        });
        await page.reload();

        await layout.clickLogout();
        dropConnection();

        await expect(getNotification(page, 'error')).toBeVisible();
        await expect(page).toHaveURL('/login');
    });

    test('says so when the request the logout waits for hangs', async ({ authenticatedPage: page }) => {
        await page.route('**/api/auth/csrf', () => new Promise<void>(() => undefined));
        await page.clock.install();
        await page.reload();

        await layout.clickLogout();

        // Steps shorter than the toast lives, or it could come and go between two looks
        await expect(async () => {
            await page.clock.runFor(2000);
            await expect(getNotification(page, 'error')).toBeVisible({ timeout: 100 });
        }).toPass({ intervals: [50], timeout: 20_000 });
        await expect(page).toHaveURL('/login');
    });
});
