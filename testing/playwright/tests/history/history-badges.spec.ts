import { test, expect, mockAuthApi, mockGlobalHistory, mockHistoryCounts } from '../../fixtures';
import { mockUsers } from '../../mocks';
import { HistoryPage } from '../../pages/history.page';

test.describe('History tab badges', () => {
    test('moderator sees badges with pending counts', async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockGlobalHistory(page);
        await mockHistoryCounts(page, { articles: 5, news: 2, pictures: 0 });

        await page.goto('/history/articles');
        const history = new HistoryPage(page);
        await history.waitForReady();

        await expect(history.badgeFor(history.tabArticles)).toHaveText('5');
        await expect(history.badgeFor(history.tabNews)).toHaveText('2');
        await expect(history.badgeFor(history.tabPictures)).toBeHidden();
    });

    test('regular user does not see badges', async ({ authenticatedPage: page }) => {
        await mockGlobalHistory(page);
        await mockHistoryCounts(page, { articles: 5, news: 2, pictures: 3 });

        await page.goto('/history/articles');
        const history = new HistoryPage(page);
        await history.waitForReady();

        await expect(history.badgeFor(history.tabArticles)).toBeHidden();
        await expect(history.badgeFor(history.tabNews)).toBeHidden();
        await expect(history.badgeFor(history.tabPictures)).toBeHidden();
    });

    test('moderator sees no badges when all counts are zero', async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockGlobalHistory(page);
        await mockHistoryCounts(page, { articles: 0, news: 0, pictures: 0 });

        await page.goto('/history/articles');
        const history = new HistoryPage(page);
        await history.waitForReady();

        await expect(history.badgeFor(history.tabArticles)).toBeHidden();
        await expect(history.badgeFor(history.tabNews)).toBeHidden();
        await expect(history.badgeFor(history.tabPictures)).toBeHidden();
    });
});
