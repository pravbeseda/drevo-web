import {
    test,
    expect,
    mockArticleModerate,
    mockArticleHistory,
    mockAuthApi,
    mockGlobalHistory,
    mockGlobalHistoryPaged,
    mockHistoryCounts,
    mockVersionPairs,
} from '../../fixtures';
import { createArticleHistoryItemDto, createArticleHistoryResponse, mockUsers } from '../../mocks';
import { createModerationResponseDto, createVersionComparisonDto } from '../../mocks/articles';
import { HistoryPage } from '../../pages/history.page';
import { ModerationSheetPage } from '../../pages/moderation-sheet.page';
import { ModerationDto } from '@drevo-web/shared';

const VERSION = 420;
const EARLIER_VERSION = 419;
const PENDING_TITLE = 'Статья на проверке';
const CANCELLED_TITLE = 'Отменённая статья';
const PAGE_SIZE = 25;

const historyItems = [
    createArticleHistoryItemDto({ versionId: 421, articleId: 43, title: CANCELLED_TITLE, moderation: 'cancelled' }),
    createArticleHistoryItemDto({ versionId: VERSION, articleId: 42, title: PENDING_TITLE, moderation: 'pending' }),
    createArticleHistoryItemDto({
        versionId: EARLIER_VERSION,
        articleId: 42,
        title: PENDING_TITLE,
        moderation: 'pending',
    }),
];

test.describe('History moderation', () => {
    let history: HistoryPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockHistoryCounts(page);
        await mockGlobalHistory(page, createArticleHistoryResponse(historyItems));
        history = new HistoryPage(page);
    });

    test('a regular user sees the status icon only', async () => {
        await history.gotoArticles();
        await history.waitForReady();

        const row = history.historyItemByTitle(PENDING_TITLE).first();
        await expect(history.statusIcon(row)).toBeVisible();
        await expect(history.moderateButton(row)).toHaveCount(0);
    });

    test('an admin can moderate from the status icon', async ({ authenticatedPage: page }) => {
        await mockAuthApi(page, mockUsers.admin);
        await history.gotoArticles();
        await history.waitForReady();

        await expect(history.moderateButton(history.historyItemByTitle(PENDING_TITLE).first())).toBeVisible();
    });

    test('a moderator approves a version from its status icon', async ({ authenticatedPage: page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockVersionPairs(
            page,
            VERSION,
            createVersionComparisonDto({ versionId: VERSION, content: 'Новый текст.' }, { content: 'Старый текст.' }),
        );
        await mockArticleModerate(page, createModerationResponseDto({ versionId: VERSION, approved: 1 }));
        // The backend approves the article's earlier pending versions along with this one.
        await mockArticleHistory(
            page,
            42,
            createArticleHistoryResponse([
                createArticleHistoryItemDto({
                    versionId: VERSION,
                    articleId: 42,
                    title: PENDING_TITLE,
                    moderation: 'approved',
                }),
                createArticleHistoryItemDto({
                    versionId: EARLIER_VERSION,
                    articleId: 42,
                    title: PENDING_TITLE,
                    moderation: 'approved',
                }),
            ]),
        );
        const sheet = new ModerationSheetPage(page);
        await history.gotoArticles();
        await history.waitForReady();
        const [row, earlierRow] = [0, 1].map(index => history.historyItemByTitle(PENDING_TITLE).nth(index));

        await expect(history.moderateButton(history.historyItemByTitle(CANCELLED_TITLE))).toHaveCount(0);

        await history.moderateButton(row).click();
        await sheet.waitForReady();
        await sheet.approveButton.click();

        await expect(sheet.approveButton).toBeHidden();
        await expect(history.statusIcon(row)).toHaveClass(/approved/);
        await expect(history.statusIcon(earlierRow)).toHaveClass(/approved/);
    });

    test('«Непроверенные» still lists every pending version after one is approved', async ({
        authenticatedPage: page,
    }) => {
        // Two full pages and two versions more: one takes the place of the approved version, one stays on page 3.
        const pendingIds = Array.from({ length: 2 * PAGE_SIZE + 2 }, (_, index) => 2 * PAGE_SIZE + 2 - index);
        const approvedId = pendingIds[0];
        const title = (id: number): string => `Статья ${id}.`;
        const item = (id: number, moderation: ModerationDto) =>
            createArticleHistoryItemDto({ versionId: id, articleId: id, title: title(id), moderation });
        await mockAuthApi(page, mockUsers.moderator);
        await mockGlobalHistoryPaged(page, requested =>
            createArticleHistoryResponse(
                pendingIds.slice((requested - 1) * PAGE_SIZE, requested * PAGE_SIZE).map(id => item(id, 'pending')),
                { total: pendingIds.length, page: requested },
            ),
        );
        await mockArticleHistory(page, approvedId, createArticleHistoryResponse([item(approvedId, 'approved')]));
        await mockVersionPairs(
            page,
            approvedId,
            createVersionComparisonDto({ versionId: approvedId, content: 'Новый текст.' }, { content: 'Старый.' }),
        );
        await mockArticleModerate(
            page,
            createModerationResponseDto({ versionId: approvedId, articleId: approvedId, approved: 1 }),
        );
        const sheet = new ModerationSheetPage(page);
        await history.gotoArticles();
        await history.waitForReady();
        await history.selectUncheckedFilter();

        await history.moderateButton(history.historyItemByTitle(title(approvedId))).click();
        await sheet.waitForReady();
        pendingIds.shift();
        await sheet.approveButton.click();
        await expect(sheet.approveButton).toBeHidden();

        await expect(async () => {
            await history.scrollToEnd();
            await expect(history.historyItemByTitle(title(2))).toBeVisible({ timeout: 500 });
            await expect(history.historyItemByTitle(title(1))).toBeVisible({ timeout: 500 });
        }).toPass({ timeout: 10_000 });
    });
});
