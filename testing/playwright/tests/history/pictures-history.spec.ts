import {
    test,
    expect,
    mockPicturesApi,
    mockPicturesEmpty,
    mockPicturesError,
    mockPicturesPendingList,
    mockPicturesPendingEmpty,
    mockPicturesPendingError,
    mockPictureImages,
    mockPictureDetail,
    mockPictureUsage,
    mockPicturePending,
} from '../../fixtures';
import { createPictureDto, createPictureRequestDto, createPicturesListResponse, mockPictureData } from '../../mocks';
import { PicturesHistoryPage } from '../../pages/pictures-history.page';
import { assertIsDefined } from '@drevo-web/shared';

/** The largest page the API gives; it answers 400 to a request for a larger one. */
const MAX_PAGE_SIZE = 100;

test.describe('Pictures history page', () => {
    test('shows recent items list', async ({ authenticatedPage: page }) => {
        const pictures = [createPictureDto({ id: 1, title: 'Первая' }), createPictureDto({ id: 2, title: 'Вторая' })];
        await mockPicturesPendingEmpty(page);
        await mockPicturesApi(page, createPicturesListResponse(pictures));
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.picturesList).toBeVisible();
        await expect(history.recentItems).toHaveCount(2);
        await expect(history.recentItemTitles.first()).toHaveText('Первая');
    });

    test('shows empty state when no data', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingEmpty(page);
        await mockPicturesEmpty(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.recentEmpty).toBeVisible();
    });

    test('shows error on recent API failure', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingEmpty(page);
        await mockPicturesError(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.recentError).toBeVisible();
    });

    test('shows pending cards when pending items exist', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [
            createPictureRequestDto({
                picture: createPictureDto({ id: 10, title: 'Картинка А' }),
                title: 'Новое описание',
            }),
        ]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingCards).toHaveCount(1);
        await expect(history.pendingCardTitles.first()).toHaveText('Картинка А');
    });

    test('shows pending type label and author', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [
            createPictureRequestDto({
                type: 'delete',
                picture: createPictureDto({ id: 10, uploader: { id: 601, name: 'Загрузивший' } }),
                title: null,
                reason: 'Дубликат',
                requester: { id: 602, name: 'Просящий' },
            }),
        ]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingItemTypes.first()).toHaveText('Удаление иллюстрации');
        await expect(history.pendingItemAuthors.first()).toHaveText('Просящий');
    });

    test('shows the proposed source and the reason', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [
            createPictureRequestDto({
                picture: createPictureDto({ title: 'Картинка А' }),
                title: 'Картинка А',
                source: 'Архив музея',
                reason: 'Нашёлся оригинал',
            }),
        ]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingItemTypes).toHaveText('Изменение источника');
        await expect(history.pendingItemSources).toContainText('Архив музея');
        await expect(history.pendingItemReasons).toContainText('Нашёлся оригинал');
    });

    test('groups multiple pending for same picture into one card', async ({ authenticatedPage: page }) => {
        const shared = createPictureDto({ id: 10, title: 'Общая картинка' });
        const other = createPictureDto({ id: 20, title: 'Другая картинка' });
        await mockPicturesPendingList(page, [
            createPictureRequestDto({ id: 1, picture: shared }),
            createPictureRequestDto({ id: 2, picture: other }),
            createPictureRequestDto({
                id: 3,
                type: 'replace',
                picture: shared,
                title: shared.title,
                source: shared.source,
                imageUrl: '/images/pending/10_pp3.jpg',
            }),
        ]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingCardTitles).toHaveText(['Общая картинка', 'Другая картинка']);
        await expect(history.pendingItemTypes).toHaveText(['Изменение описания', 'Замена файла', 'Изменение описания']);
    });

    test('shows pending cards above recent items', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [
            createPictureRequestDto({ picture: createPictureDto({ id: 10, title: 'Pending картинка' }) }),
        ]);
        await mockPicturesApi(page, createPicturesListResponse([createPictureDto({ id: 20, title: 'Недавняя' })]));
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingCards).toHaveCount(1);
        await expect(history.recentItems).toHaveCount(1);

        const pendingBox = await history.pendingCards.first().boundingBox();
        const recentBox = await history.recentItems.first().boundingBox();
        assertIsDefined(pendingBox, 'Pending card bounding box is undefined');
        assertIsDefined(recentBox, 'Recent item bounding box is undefined');
        expect(pendingBox.y).toBeLessThan(recentBox.y);
    });

    test('shows only pending cards when recent is empty', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [
            createPictureRequestDto({
                type: 'replace',
                picture: createPictureDto({ id: 10, title: 'Только pending' }),
                imageUrl: '/images/pending/10_pp1.jpg',
            }),
        ]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingCards).toHaveCount(1);
        await expect(history.recentItems).toHaveCount(0);
    });

    test('clicking pending card navigates to picture detail', async ({ authenticatedPage: page }) => {
        const PICTURE_ID = 42;
        const picture = createPictureDto({ id: PICTURE_ID, title: 'Navigable' });
        await mockPicturesPendingList(page, [createPictureRequestDto({ picture })]);
        await mockPicturesEmpty(page);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, picture);
        await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
        await mockPicturePending(page, PICTURE_ID, []);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await history.pendingCards.first().click();
        await expect(page).toHaveURL(`/pictures/${PICTURE_ID}`);
    });

    test('asks for no more requests at once than the API gives', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingList(page, [createPictureRequestDto()]);
        await page.route(/\/api\/v2\/picture-requests\?/, route => {
            const size = Number(new URL(route.request().url()).searchParams.get('size'));
            return size > MAX_PAGE_SIZE ? route.fulfill({ status: 400 }) : route.fallback();
        });
        await mockPicturesEmpty(page);
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.pendingCards).toHaveCount(1);
    });

    test('shows inline pending error when pending fails but recent loads', async ({ authenticatedPage: page }) => {
        await mockPicturesPendingError(page);
        await mockPicturesApi(page, createPicturesListResponse([createPictureDto({ id: 1, title: 'Недавняя' })]));
        await mockPictureImages(page);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await expect(history.picturesList).toBeVisible();
        await expect(history.recentItems).toHaveCount(1);
        await expect(history.pendingError).toBeVisible();
        await expect(history.pendingError).toHaveText('Не удалось загрузить ожидающие модерации');
    });

    test('clicking recent item navigates to picture detail', async ({ authenticatedPage: page }) => {
        const PICTURE_ID = 33;
        const picture = createPictureDto({ id: PICTURE_ID, title: 'Click me' });
        await mockPicturesPendingEmpty(page);
        await mockPicturesApi(page, createPicturesListResponse([picture]));
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, picture);
        await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
        await mockPicturePending(page, PICTURE_ID, []);

        await page.goto('/history/pictures');
        const history = new PicturesHistoryPage(page);
        await history.waitForReady();

        await history.recentItems.first().click();
        await expect(page).toHaveURL(`/pictures/${PICTURE_ID}`);
    });
});
