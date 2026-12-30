import {
    test,
    expect,
    mockPictureDetail,
    mockPictureUsage,
    mockPicturePending,
    mockPicturesApi,
    mockPictureDelete,
    mockPictureDeletePending,
    mockPictureDeleteConflict,
    mockPictureImages,
    mockAuthApi,
    bypassSsr,
} from '../../fixtures';
import {
    createPictureDto,
    createPictureShowingPageDto,
    createPictureV1Dto,
    mockPictureData,
    mockUsers,
} from '../../mocks';
import { getNotification } from '../../helpers/notification';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { PictureUsageDto } from '@drevo-web/shared';
import { Page } from '@playwright/test';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({ id: PICTURE_ID, title: 'Тестовая иллюстрация' });

test.describe('Picture detail — deletion', () => {
    let detail: PictureDetailPage;

    test.describe('with articles', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            detail = await openPicture(page, mockPictureData.usage);
        });

        test('delete button is disabled when articles exist', async () => {
            // It is disabled until the articles are there, too.
            await expect(detail.articleLinks).toHaveCount(2);

            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeDisabled();
        });
    });

    test.describe('without articles and news', () => {
        let sentMethods: string[];

        test.beforeEach(async ({ authenticatedPage: page }) => {
            // Also where nothing should be sent, so that a broken scenario writes to no live backend.
            await mockPictureDeletePending(page, PICTURE_ID);
            detail = await openPicture(page, mockPictureData.noUsage);
            sentMethods = watchSentMethods(page);
        });

        test('delete button is enabled when no page shows the picture', async () => {
            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeEnabled();
        });

        test('sends nothing without a reason', async () => {
            await detail.openMobileMenu();
            await detail.deleteAction.click();

            await expect(detail.deleteDialogHeading).toContainText('Удаление иллюстрации');
            await detail.deleteDialogConfirm.click();
            await expect(detail.deleteDialogReasonError).toHaveText('Укажите причину удаления');
            expect(sentMethods).not.toContain('DELETE');
        });

        test('cancel does not delete', async ({ authenticatedPage: page }) => {
            await detail.openMobileMenu();
            await detail.deleteAction.click();
            await detail.deleteDialogCancel.click();

            await expect(detail.deleteDialogHeading).toBeHidden();
            expect(sentMethods).not.toContain('DELETE');
            await expect(getNotification(page)).toBeHidden();
        });

        test('a request carries the reason and leaves the reader on the page', async ({ authenticatedPage: page }) => {
            const [request] = await Promise.all([
                page.waitForRequest(sent => sent.method() === 'DELETE'),
                detail.requestDeletion('Повтор другой иллюстрации'),
            ]);

            expect(request.postDataJSON()).toEqual({ pp_reason: 'Повтор другой иллюстрации' });
            await expect(getNotification(page, 'info')).toContainText('Запрос на удаление отправлен на модерацию');
            await expect(page).toHaveURL(new RegExp(`/pictures/${PICTURE_ID}`));
        });

        test('409 conflict explains the refusal and names the news that came to show the picture', async ({
            authenticatedPage: page,
        }) => {
            await expect(detail.articlesEmpty).toBeVisible();
            await mockPictureDeleteConflict(page, PICTURE_ID);
            await mockPictureUsage(page, PICTURE_ID, {
                articles: [],
                news: [createPictureShowingPageDto({ id: 30, title: 'Свежая новость' })],
            });

            await detail.requestDeletion('Повтор другой иллюстрации');

            await expect(getNotification(page, 'error')).toContainText(
                'Иллюстрация используется в статьях или новостях и не может быть удалена',
            );
            await expect(detail.newsLinks).toHaveText('Свежая новость');
            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeDisabled();
        });
    });

    test.describe('by a moderator', () => {
        let sentMethods: string[];

        test.beforeEach(async ({ page }) => {
            await mockAuthApi(page, mockUsers.moderator);
            await mockPictureDelete(page, PICTURE_ID, createPictureV1Dto({ pic_id: PICTURE_ID }));
            // A deletion opens the gallery.
            await mockPicturesApi(page);
            detail = await openPicture(page, mockPictureData.noUsage);
            sentMethods = watchSentMethods(page);
            await detail.openMobileMenu();
            await detail.deleteAction.click();
        });

        test('cancel confirmation does not delete', async ({ page }) => {
            await expect(detail.confirmationTitle).toContainText('Удаление иллюстрации');
            await detail.confirmationCancel.click();

            await expect(detail.confirmationTitle).toBeHidden();
            expect(sentMethods).not.toContain('DELETE');
            await expect(getNotification(page)).toBeHidden();
        });

        test('successful delete redirects and shows success notification', async ({ page }) => {
            await detail.confirmationConfirm.click();

            await expect(getNotification(page, 'success')).toContainText('Иллюстрация удалена');
            await expect(page).toHaveURL(/\/pictures$/);
        });
    });
});

async function openPicture(page: Page, usage: PictureUsageDto): Promise<PictureDetailPage> {
    await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
    await mockPictureImages(page);
    await mockPictureDetail(page, PICTURE_ID, PICTURE);
    await mockPictureUsage(page, PICTURE_ID, usage);
    await mockPicturePending(page, PICTURE_ID);
    const detail = new PictureDetailPage(page);
    await page.goto(`/pictures/${PICTURE_ID}`);
    await detail.waitForReady();
    return detail;
}

/** The methods of the requests the page sends from now on. */
function watchSentMethods(page: Page): string[] {
    const methods: string[] = [];
    page.on('request', request => methods.push(request.method()));
    return methods;
}
