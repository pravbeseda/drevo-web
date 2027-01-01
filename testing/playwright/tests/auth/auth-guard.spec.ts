import { bypassSsr, expect, holdSessionCheck, mockArticlesApi, test } from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import { LayoutPage } from '../../pages/layout.page';
import { LoginPage } from '../../pages/login.page';
import { SearchPage } from '../../pages/search.page';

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

        test('takes the search opened meanwhile away with the header', async ({ unauthenticatedPage: page }) => {
            await mockArticlesApi(page);
            await bypassSsr(page, '/');
            const session = await holdSessionCheck(page);
            await page.goto('/');
            await new LayoutPage(page).openSearch();

            await session.release();

            await new LoginPage(page).waitForReady();
            await expect(new SearchPage(page).container).toBeHidden();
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
            await page.route('**/api/auth/me', route => route.abort('internetdisconnected'), { times: 1 });
            await page.route('**/api/auth/csrf', route => route.abort('internetdisconnected'), { times: 1 });
            const sessionConfirmed = page.waitForResponse('**/api/auth/me');

            await page.goto('/');
            await sessionConfirmed;
            await new LayoutPage(page).waitForAuthReady();

            await expect(page).toHaveURL('/');
            await expect(getNotification(page, 'error')).toHaveCount(0);
        });
    });
});
