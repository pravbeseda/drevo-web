import {
    test,
    expect,
    mockPictureDetail,
    mockPictureNotFound,
    mockPictureDetailError,
    mockPictureUsage,
    mockPictureUsageError,
    mockPicturePending,
    mockPictureUpdate,
    mockPictureChangeRequest,
    refusePictureWrites,
    mockAuthApi,
    mockPictureImages,
    bypassSsr,
} from '../../fixtures';
import { readFormField } from '../../helpers/form-data';
import { getNotification } from '../../helpers/notification';
import { watchSentMethods } from '../../helpers/sent-methods';
import { createPictureDto, createPictureShowingPageDto, mockPictureData, mockUsers } from '../../mocks';
import { LayoutPage } from '../../pages/layout.page';
import { LoginPage } from '../../pages/login.page';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { Page } from '@playwright/test';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    id: PICTURE_ID,
    title: 'Тестовая иллюстрация',
    source: 'Открытка 1912 года',
    uploader: { id: 7, name: 'testuser' },
    width: 1024,
    height: 768,
});

test.describe('Picture detail', () => {
    let detail: PictureDetailPage;

    test.beforeEach(async ({ page }) => {
        await refusePictureWrites(page);
    });

    test.describe('Display', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();
        });

        test('shows picture image', async () => {
            await expect(detail.image).toBeVisible();
        });

        test('shows picture title', async () => {
            await expect(detail.title).toHaveText('Тестовая иллюстрация');
        });

        test('shows the source', async () => {
            await expect(detail.source).toHaveText('Открытка 1912 года');
        });

        test('shows author', async () => {
            await expect(detail.author).toHaveText('testuser');
        });

        test('shows dimensions', async () => {
            await expect(detail.dimensions).toContainText('1024 × 768');
        });
    });

    test.describe('Pages that show the picture', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
        });

        test('links the articles and says nothing about news when none show it', async ({
            authenticatedPage: page,
        }) => {
            await mockPictureUsage(page, PICTURE_ID, mockPictureData.usage);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();

            await expect(detail.articles).toBeVisible();
            await expect(detail.articleLinks).toHaveText(['Первая статья', 'Вторая статья']);
            await expect(detail.articleLinks.first()).toHaveAttribute('href', '/articles/10');
            await expect(detail.newsSection).toHaveCount(0);
        });

        test('shows empty message when no articles', async ({ authenticatedPage: page }) => {
            await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();

            await expect(detail.articlesEmpty).toBeVisible();
            await expect(detail.articlesEmpty).toHaveText('Нет');
            await expect(detail.newsSection).toHaveCount(0);
        });

        test('links the news and forbids the deletion when only news show it', async ({ authenticatedPage: page }) => {
            await mockPictureUsage(page, PICTURE_ID, {
                articles: [],
                news: [
                    createPictureShowingPageDto({ id: 30, title: 'Первая новость' }),
                    createPictureShowingPageDto({ id: 40, title: 'Вторая новость' }),
                ],
            });
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();

            await expect(detail.newsSection).toContainText('Используется в новостях');
            await expect(detail.news).toBeVisible();
            await expect(detail.newsLinks).toHaveText(['Первая новость', 'Вторая новость']);
            await expect(detail.newsLinks.first()).toHaveAttribute('href', '/news/30');
            await expect(detail.newsLinks.nth(1)).toHaveAttribute('href', '/news/40');
            await expect(detail.articlesEmpty).toHaveText('Нет');
            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeDisabled();
        });

        test('shows error when the pages fail to load', async ({ authenticatedPage: page }) => {
            await mockPictureUsageError(page, PICTURE_ID);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();

            await expect(detail.articlesError).toBeVisible();
            await expect(detail.articlesError).toHaveText('Не удалось загрузить');
        });
    });

    test.describe('Text editing', () => {
        async function openPicture(page: Page, picture = PICTURE): Promise<void> {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, picture);
            await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();
        }

        test('a moderator changes the title and the source at once', async ({ page }) => {
            await mockAuthApi(page, mockUsers.moderator);
            await mockPictureUpdate(page, PICTURE_ID, {
                ...PICTURE,
                title: 'Обновлённое описание',
                source: 'Архив музея',
            });
            await openPicture(page, { ...PICTURE, canEdit: true });

            await detail.openEditDialog();
            await expect(detail.editDialogReason).toBeHidden();
            await detail.editDialogTitle.fill('Обновлённое описание');
            await detail.editDialogSource.fill('Архив музея');
            const [request] = await Promise.all([
                page.waitForRequest(sent => sent.method() === 'PATCH'),
                detail.editDialogConfirm.click(),
            ]);

            expect(request.postDataJSON()).toEqual({ title: 'Обновлённое описание', source: 'Архив музея' });
            await expect(getNotification(page, 'success')).toContainText('Иллюстрация изменена');
            await expect(detail.title).toHaveText('Обновлённое описание');
            await expect(detail.source).toHaveText('Архив музея');
        });

        test('the header and the tab follow the new caption', async ({ page }) => {
            await mockAuthApi(page, mockUsers.moderator);
            await mockPictureUpdate(page, PICTURE_ID, { ...PICTURE, title: 'Обновлённое описание' });
            await openPicture(page, { ...PICTURE, canEdit: true });
            const { titleHeading } = new LayoutPage(page);
            await expect(titleHeading).toHaveText('Тестовая иллюстрация');

            await detail.openEditDialog();
            await detail.editDialogTitle.fill('Обновлённое описание');
            await detail.editDialogConfirm.click();

            await expect(titleHeading).toHaveText('Обновлённое описание');
            await expect(page).toHaveTitle('🖼️ Обновлённое описание - Древо');
        });

        test('an uploader changes a picture still open to them at once', async ({ authenticatedPage: page }) => {
            await mockPictureUpdate(page, PICTURE_ID, { ...PICTURE, canEdit: true, title: 'Новое описание' });
            await openPicture(page, { ...PICTURE, canEdit: true });

            await detail.openEditDialog();
            await expect(detail.editDialogReason).toBeHidden();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogConfirm.click();

            await expect(getNotification(page, 'success')).toContainText('Иллюстрация изменена');
            await expect(detail.title).toHaveText('Новое описание');
        });

        test('an uploader whose time ran out gets the texts back and asks a moderator', async ({
            authenticatedPage: page,
        }) => {
            await mockPictureUpdate(page, PICTURE_ID, { refused: 403, type: 'picture-not-editable' });
            await mockPictureChangeRequest(page, PICTURE_ID);
            await openPicture(page, { ...PICTURE, canEdit: true });
            const sentMethods = watchSentMethods(page);

            await detail.openEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogConfirm.click();

            await expect(detail.editDialogError).toContainText('можно только через модератора');
            await expect(detail.editDialogTitle).toHaveValue('Новое описание');
            expect(sentMethods).not.toContain('POST');

            await detail.waitForEditDialog();
            await detail.editDialogReason.fill('Опечатка');
            const [request] = await Promise.all([
                page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/requests`),
                detail.editDialogConfirm.click(),
            ]);

            expect(readFormField(request, 'type')).toBe('edit');
            expect(readFormField(request, 'title')).toBe('Новое описание');
            expect(readFormField(request, 'reason')).toBe('Опечатка');
            await expect(getNotification(page, 'info')).toContainText('Изменение иллюстрации отправлено на модерацию');
        });

        test('a regular user sends both texts and the reason for moderation', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID);
            await openPicture(page);

            await detail.openEditDialog();
            await expect(detail.editDialogTitle).toHaveValue('Тестовая иллюстрация');
            await expect(detail.editDialogSource).toHaveValue('Открытка 1912 года');
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogReason.fill('Опечатка');
            const [request] = await Promise.all([
                page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/requests`),
                detail.editDialogConfirm.click(),
            ]);

            expect(request.method()).toBe('POST');
            expect(readFormField(request, 'type')).toBe('edit');
            expect(readFormField(request, 'title')).toBe('Новое описание');
            expect(readFormField(request, 'source')).toBe('Открытка 1912 года');
            expect(readFormField(request, 'reason')).toBe('Опечатка');
            await expect(getNotification(page, 'info')).toContainText('Изменение иллюстрации отправлено на модерацию');
            await expect(detail.title).toHaveText('Тестовая иллюстрация');
        });

        test('a picture without a source asks for one', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID);
            await openPicture(page, { ...PICTURE, source: null });
            await expect(detail.source).toBeHidden();

            await detail.openEditDialog();
            await detail.editDialogTitle.fill('Описание без опечатки');
            await detail.editDialogConfirm.click();
            await expect(detail.editDialogSourceError).toHaveText('Укажите источник иллюстрации');
            await expect(detail.editDialogSource).toBeFocused();

            await detail.editDialogSource.fill('Архив музея');
            await detail.editDialogConfirm.click();

            await expect(getNotification(page, 'info')).toContainText('Изменение иллюстрации отправлено на модерацию');
        });

        test('selecting the source to copy it does not open the dialog', async ({ authenticatedPage: page }) => {
            await openPicture(page);

            await detail.selectSourceByMouse();

            await expect(detail.dialog).toHaveCount(0);
            expect(await detail.selectedText()).not.toBe('');
        });

        test('a refusal stands under its field, with the typed texts', async ({ authenticatedPage: page }) => {
            const refusal = 'Подпись слишком короткая. Минимальная длина: 5';
            await mockPictureChangeRequest(page, PICTURE_ID, {
                refused: 422,
                type: 'picture-refused',
                details: { errors: { title: [refusal] } },
            });
            await openPicture(page);

            await detail.openEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogReason.fill('Опечатка');
            await detail.editDialogConfirm.click();

            await expect(detail.editDialogTitleError).toHaveText(refusal);
            await expect(detail.editDialogTitle).toHaveValue('Новое описание');
            await expect(detail.editDialogReason).toHaveValue('Опечатка');
        });

        test('a failure gives the typed texts back', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID, { refused: 500 });
            await openPicture(page);

            await detail.openEditDialog();
            await detail.editDialogSource.fill('Архив музея');
            await detail.editDialogReason.fill('Нашёлся оригинал');
            await Promise.all([
                page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/requests`),
                detail.editDialogConfirm.click(),
            ]);

            await expect(
                getNotification(page, 'error').filter({ hasText: 'Не удалось изменить иллюстрацию' }),
            ).toBeVisible();
            await expect(detail.editDialogSource).toHaveValue('Архив музея');
            await expect(detail.editDialogReason).toHaveValue('Нашёлся оригинал');
        });

        test('an ended session leads to the login form, with no dialog over it', async ({
            authenticatedPage: page,
        }) => {
            await mockPictureChangeRequest(page, PICTURE_ID, { refused: 401 });
            await openPicture(page);

            await detail.openEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogConfirm.click();

            await expect(page).toHaveURL(/\/login\?returnUrl=/);
            await new LoginPage(page).waitForReady();
            await expect(detail.dialog).toHaveCount(0);
        });

        test('the fields do not scroll while there is room for them', async ({ authenticatedPage: page }) => {
            await openPicture(page);

            await detail.openEditDialog();

            await expect.poll(() => detail.editDialogOverflow()).toBe(0);
        });

        test('the buttons stay in sight on a screen too short for the fields', async ({ authenticatedPage: page }) => {
            await page.setViewportSize({ width: 390, height: 400 });
            await openPicture(page);

            await detail.openEditDialog();

            await expect(detail.editDialogConfirm).toBeInViewport({ ratio: 1 });
            await expect(detail.editDialogReason).not.toBeInViewport({ ratio: 1 });
        });
    });

    test.describe('Error states', () => {
        test('shows not-found error for non-existent picture', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, '**/pictures/999');
            await mockPictureImages(page);
            await mockPictureNotFound(page, 999);
            detail = new PictureDetailPage(page);
            await page.goto('/pictures/999');

            await expect(detail.notFoundError).toBeVisible();
            await expect(getNotification(page, 'error')).toHaveCount(0);
        });

        test('shows load error for server failure', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetailError(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);

            await expect(detail.loadError).toBeVisible();
        });

        test('shows not-found when a matrix param shadows the id', async ({ authenticatedPage: page }) => {
            // `/pictures/1;id=42` — Angular merges a segment's matrix params over
            // the positional ones, so the paramMap would name picture 42 under a
            // segment that reads `1`. Picture 42 is mocked, so a regression shows
            // the detail page here instead of failing for some unrelated reason.
            const requestedIds: string[] = [];
            page.on('request', request => {
                const match = /\/api\/v2\/pictures\/(\d+)$/.exec(new URL(request.url()).pathname);
                if (match) requestedIds.push(match[1]);
            });
            await bypassSsr(page, '**/pictures/1;id=42');
            await mockPictureImages(page);
            await mockPictureDetail(page, 42, PICTURE);
            detail = new PictureDetailPage(page);
            await page.goto('/pictures/1;id=42');

            await expect(detail.notFoundError).toBeVisible();
            expect(requestedIds).toEqual([]);
        });

        test('shows not-found for invalid ID', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, '**/pictures/abc');
            await mockPictureImages(page);
            detail = new PictureDetailPage(page);
            await page.goto('/pictures/abc');

            await expect(detail.notFoundError).toBeVisible();
        });
    });
});
