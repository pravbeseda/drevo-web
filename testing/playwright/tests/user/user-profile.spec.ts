import {
    test,
    expect,
    bypassSsr,
    mockGlobalHistory,
    mockLoginUnavailableOnce,
    mockNewsHistory,
    mockUserProfile,
    mockUserProfileNotFound,
} from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import { createArticleHistoryItemDto, createArticleHistoryResponse, createUserProfileDto } from '../../mocks';
import { HistoryPage } from '../../pages/history.page';
import { UserProfilePage } from '../../pages/user-profile.page';

/** An old account's login: the address must carry it as one segment, encoded once. */
const ODD_LOGIN = 'a/b Иван';
const ODD_LOGIN_URL = new RegExp(`/users/${encodeURIComponent(ODD_LOGIN)}$`);

/** Wide enough for the profile's two columns beside the sidebar. */
const DESKTOP_WIDTH = 1280;

const EDITS = createArticleHistoryResponse([
    createArticleHistoryItemDto(
        {
            versionId: 7,
            articleId: 42,
            title: 'Святитель Николай',
            author: 'Николай А.',
            createdAt: '2026-12-10T12:00:00',
        },
        7,
    ),
]);

test.describe('User profile', () => {
    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockUserProfile(page);
        await mockGlobalHistory(page, EDITS);
        await mockNewsHistory(page, createArticleHistoryResponse([]));
    });

    test.describe('page', () => {
        let profile: UserProfilePage;

        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, '**/users/**');
            profile = new UserProfilePage(page);
        });

        test('shows who the user is and what they did', async ({ authenticatedPage: page }) => {
            await profile.goto('nikolaya');
            await profile.waitForReady();

            await expect(profile.name).toHaveText('Николай А.');
            await expect(profile.rank).toHaveText('модератор');
            await expect(profile.registered).toContainText('с 14 марта 2009');
            await expect(profile.articleCount).toHaveText(/1\s284/);
            await expect(profile.articlePending).toHaveText('12 на проверке');
            await expect(profile.activityMonths).toHaveCount(24);
            await expect(profile.recentEditTitles).toHaveText(['Святитель Николай']);
            await expect(profile.profileTab).toHaveAttribute('aria-current', 'page');
            await expect(page).toHaveTitle(/^Николай А\./);
        });

        test('leads from the article edits to that user’s history, and back to everyone’s', async ({
            authenticatedPage: page,
        }) => {
            const history = new HistoryPage(page);
            await profile.goto('nikolaya');
            await profile.waitForReady();
            const filtered = page.waitForRequest(
                request =>
                    request.url().includes('/api/v2/article-versions?') && request.url().includes('authorId=501'),
            );

            await profile.articleTile.click();

            await filtered;
            await expect(page).toHaveURL(/\/history\/articles\?author=nikolaya$/);
            await expect(history.authorBanner).toHaveText(/Правки участника:\s*Николай А\./);

            await history.authorBannerClear.click();

            await expect(page).toHaveURL(/\/history\/articles$/);
            await expect(history.authorBanner).toBeHidden();
        });

        test('an address with a login nobody has shows an empty history, not an error', async ({
            authenticatedPage: page,
        }) => {
            const history = new HistoryPage(page);
            await mockUserProfileNotFound(page);

            await page.goto('/history/articles?author=nobody');

            await expect(history.historyEmpty).toBeVisible();
            await expect(history.authorBanner).toHaveText(/Правки участника:\s*nobody/);
            await expect(getNotification(page, 'error')).toHaveCount(0);
        });

        test('puts the person beside the activity on a wide screen', async ({ authenticatedPage: page }) => {
            await page.setViewportSize({ width: DESKTOP_WIDTH, height: 900 });
            await profile.goto('nikolaya');
            await profile.waitForReady();

            expect(await profile.layout()).toBe('columns');
        });

        test('opens the page of a login with a slash, a space and Cyrillic in it', async ({
            authenticatedPage: page,
        }) => {
            await mockUserProfile(page, createUserProfileDto({ login: ODD_LOGIN }));

            await profile.goto(ODD_LOGIN);
            await profile.waitForReady();

            await expect(page).toHaveURL(ODD_LOGIN_URL);
            await expect(profile.profileTab).toHaveAttribute('aria-current', 'page');
        });

        test('rides out a moment when the backend cannot tell who the reader is', async ({
            authenticatedPage: page,
        }) => {
            await mockLoginUnavailableOnce(page, '**/api/v2/users/**');

            await profile.goto('nikolaya');

            await expect(profile.name).toHaveText('Николай А.');
        });

        test('says so for a user nobody has', async ({ authenticatedPage: page }) => {
            await mockUserProfileNotFound(page);

            await profile.goto('nobody');

            await expect(profile.notFound).toBeVisible();
        });
    });

    test.describe('modal', () => {
        let history: HistoryPage;
        let profile: UserProfilePage;

        test.beforeEach(async ({ authenticatedPage: page }) => {
            history = new HistoryPage(page);
            profile = new UserProfilePage(page);
            await history.gotoArticles();
            await history.waitForReady();
            await history.authorLink(history.historyItemByTitle('Святитель Николай')).click();
        });

        test('opens from an author name in the history', async () => {
            await expect(profile.modal).toBeVisible();
            await expect(profile.modalName).toHaveText('Николай А.');
        });

        test('leads to the user page and gets out of the way', async ({ authenticatedPage: page }) => {
            await profile.modalPageLink.click();

            await expect(page).toHaveURL(/\/users\/nikolaya$/);
            await expect(profile.modal).toBeHidden();
            await expect(profile.name).toHaveText('Николай А.');
        });

        test('leads to the page of a login with a slash, a space and Cyrillic in it', async ({
            authenticatedPage: page,
        }) => {
            await profile.modalClose.click();
            await mockUserProfile(page, createUserProfileDto({ login: ODD_LOGIN }));
            await history.authorLink(history.historyItemByTitle('Святитель Николай')).click();

            await profile.modalPageLink.click();

            await expect(page).toHaveURL(ODD_LOGIN_URL);
            await expect(profile.modal).toBeHidden();
            await expect(profile.name).toHaveText('Николай А.');
        });

        test('gets out of the way of a link to the very page under it', async ({ authenticatedPage: page }) => {
            await profile.modalClose.click();
            await page.goto('/history/articles?author=nikolaya');
            await history.waitForReady();
            await history.authorLink(history.historyItemByTitle('Святитель Николай')).click();

            await profile.modalArticleTile.click();

            await expect(profile.modal).toBeHidden();
            await expect(page).toHaveURL(/\/history\/articles\?author=nikolaya$/);
        });

        test('closes on its close button', async () => {
            await profile.modalClose.click();

            await expect(profile.modal).toBeHidden();
        });
    });
});
