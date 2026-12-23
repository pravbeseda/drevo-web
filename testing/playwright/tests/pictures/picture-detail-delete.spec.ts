import {
    test,
    expect,
    mockPictureDetail,
    mockPictureArticles,
    mockPicturePending,
    mockPictureDelete,
    mockPictureDeletePending,
    mockPictureDeleteConflict,
    mockPictureImages,
    mockAuthApi,
    bypassSsr,
} from '../../fixtures';
import { mockUsers } from '../../mocks';
import { createPictureArticleDto, createPictureDto } from '../../mocks/pictures';
import { getNotification } from '../../helpers/notification';
import { PictureDetailPage } from '../../pages/picture-detail.page';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    pic_id: PICTURE_ID,
    pic_title: 'Тестовая иллюстрация',
    pic_user: 'testuser',
    pic_width: 1024,
    pic_height: 768,
});

test.describe('Picture detail — deletion', () => {
    let detail: PictureDetailPage;

    test.describe('with articles', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPictureArticles(page, PICTURE_ID, [createPictureArticleDto({ id: 10, title: 'Статья 1' })]);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();
        });

        test('delete button is disabled when articles exist', async () => {
            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeDisabled();
        });
    });

    test.describe('without articles', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPictureArticles(page, PICTURE_ID, []);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();
        });

        test('delete button is enabled when no articles', async () => {
            await detail.openMobileMenu();
            await expect(detail.deleteAction).toBeEnabled();
        });

        test('sends nothing without a reason', async () => {
            await detail.openMobileMenu();
            await detail.deleteAction.click();

            await expect(detail.deleteDialogHeading).toContainText('Удаление иллюстрации');
            await detail.deleteDialogConfirm.click();
            await expect(detail.deleteDialogReasonError).toHaveText('Укажите причину удаления');
        });

        test('cancel does not delete', async ({ authenticatedPage: page }) => {
            await detail.openMobileMenu();
            await detail.deleteAction.click();
            await detail.deleteDialogCancel.click();

            await expect(detail.deleteDialogHeading).toBeHidden();
            await expect(getNotification(page)).toBeHidden();
        });

        test('a request carries the reason and leaves the reader on the page', async ({ authenticatedPage: page }) => {
            await mockPictureDeletePending(page, PICTURE_ID);

            const [request] = await Promise.all([
                page.waitForRequest(sent => sent.method() === 'DELETE'),
                detail.requestDeletion('Повтор другой иллюстрации'),
            ]);

            expect(request.postDataJSON()).toEqual({ pp_reason: 'Повтор другой иллюстрации' });
            await expect(getNotification(page, 'info')).toContainText('Запрос на удаление отправлен на модерацию');
            await expect(page).toHaveURL(new RegExp(`/pictures/${PICTURE_ID}`));
        });

        test('409 conflict shows specific error message', async ({ authenticatedPage: page }) => {
            await mockPictureDeleteConflict(page, PICTURE_ID);

            await detail.requestDeletion('Повтор другой иллюстрации');

            await expect(getNotification(page, 'error')).toContainText(
                'Иллюстрация используется в статьях и не может быть удалена',
            );
        });
    });

    test.describe('by a moderator', () => {
        test.beforeEach(async ({ page }) => {
            await mockAuthApi(page, mockUsers.moderator);
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPictureArticles(page, PICTURE_ID, []);
            await mockPicturePending(page, PICTURE_ID);
            detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();
            await detail.openMobileMenu();
            await detail.deleteAction.click();
        });

        test('cancel confirmation does not delete', async ({ page }) => {
            await expect(detail.confirmationTitle).toContainText('Удаление иллюстрации');
            await detail.confirmationCancel.click();

            await expect(detail.confirmationTitle).toBeHidden();
            await expect(getNotification(page)).toBeHidden();
        });

        test('successful delete redirects and shows success notification', async ({ page }) => {
            await mockPictureDelete(page, PICTURE_ID, PICTURE);

            await detail.confirmationConfirm.click();

            await expect(getNotification(page, 'success')).toContainText('Иллюстрация удалена');
            await expect(page).toHaveURL(/\/pictures$/);
        });
    });
});
