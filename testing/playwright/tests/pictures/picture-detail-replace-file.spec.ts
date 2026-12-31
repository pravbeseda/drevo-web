import {
    test,
    expect,
    mockPictureDetail,
    mockPictureUsage,
    mockPicturePending,
    mockPictureReplaceFile,
    mockPicturesApi,
    mockPictureChangeRequest,
    refusePictureWrites,
    mockAuthApi,
    mockPictureImages,
    bypassSsr,
} from '../../fixtures';
import { createPictureDto, mockPictureData, mockUsers } from '../../mocks';
import { readFormField } from '../../helpers/form-data';
import { getNotification } from '../../helpers/notification';
import { watchSentMethods } from '../../helpers/sent-methods';
import { LayoutPage } from '../../pages/layout.page';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { PictureGalleryPage } from '../../pages/picture-gallery.page';
import { Page, Route } from '@playwright/test';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    id: PICTURE_ID,
    title: 'Тестовая иллюстрация',
    source: 'Открытка 1912 года',
    width: 1024,
    height: 768,
});

/** Minimal buffer — mimeType determines file.type, not magic bytes */
const NEW_PHOTO = {
    name: 'new-photo.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
};

/** Helper: select a file via the hidden input (bypasses native file dialog) */
async function selectFile(
    detail: PictureDetailPage,
    options: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
    await detail.fileInput.setInputFiles(options);
}

test.describe('Picture detail — file replacement', () => {
    let detail: PictureDetailPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        detail = await openPicture(page);
    });

    test('shows replace file action button', async () => {
        await detail.openMobileMenu();
        await expect(detail.replaceFileAction).toBeVisible();
    });

    test.describe('Validation', () => {
        test('shows error for non-JPEG file', async ({ authenticatedPage: page }) => {
            await selectFile(detail, {
                name: 'photo.png',
                mimeType: 'image/png',
                buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
            });

            const notification = getNotification(page, 'error');
            await expect(notification).toContainText('Допустимый формат — только JPEG');
        });

        test('shows error for file exceeding 500KB', async ({ authenticatedPage: page }) => {
            const largeBuffer = Buffer.alloc(501 * 1024, 0);

            await selectFile(detail, {
                name: 'large.jpg',
                mimeType: 'image/jpeg',
                buffer: largeBuffer,
            });

            const notification = getNotification(page, 'error');
            await expect(notification).toContainText('Максимальный размер файла — 500 КБ');
        });

        test('does not open dialog for invalid file', async ({ authenticatedPage: page }) => {
            await selectFile(detail, {
                name: 'photo.png',
                mimeType: 'image/png',
                buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
            });

            await expect(getNotification(page, 'error')).toBeVisible();
            await expect(detail.dialog).toHaveCount(0);
        });
    });

    test.describe('Dialog', () => {
        test('opens dialog with preview and pre-filled texts', async () => {
            await selectFile(detail, NEW_PHOTO);

            await expect(detail.editDialogHeading).toBeVisible();
            await expect(detail.editDialogPreview).toBeVisible();
            await expect(detail.editDialogTitle).toHaveValue('Тестовая иллюстрация');
            await expect(detail.editDialogSource).toHaveValue('Открытка 1912 года');
        });

        test('closes dialog on cancel without uploading', async ({ authenticatedPage: page }) => {
            const sentMethods = watchSentMethods(page);

            await selectFile(detail, NEW_PHOTO);

            await detail.editDialogCancel.click();

            await expect(detail.editDialogHeading).toBeHidden();
            expect(sentMethods).not.toContain('POST');
            const notification = getNotification(page);
            await expect(notification).toBeHidden();
        });
    });

    test.describe('Upload', () => {
        test('pending upload shows info notification', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID);

            await selectFile(detail, NEW_PHOTO);

            await detail.editDialogConfirm.click();

            const notification = getNotification(page, 'info');
            await expect(notification).toContainText('Изменение иллюстрации отправлено на модерацию');
        });

        test('upload error shows error notification', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID, { refused: 500 });

            await selectFile(detail, NEW_PHOTO);

            await Promise.all([
                page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/requests`),
                detail.editDialogConfirm.click(),
            ]);

            const notification = getNotification(page, 'error').filter({
                hasText: 'Не удалось заменить файл иллюстрации',
            });
            await expect(notification).toBeVisible();
        });

        test('a refused file is explained under the heading', async ({ authenticatedPage: page }) => {
            const refusal = 'Недопустимый формат файла. Разрешён только JPEG';
            await mockPictureChangeRequest(page, PICTURE_ID, {
                refused: 422,
                type: 'picture-refused',
                details: { errors: { file: [refusal] } },
            });

            await selectFile(detail, NEW_PHOTO);
            await detail.waitForEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogConfirm.click();

            await expect(detail.editDialogError).toHaveText(refusal);
            await expect(detail.editDialogTitle).toHaveValue('Новое описание');
        });

        test('sends the file and the texts to a moderator', async ({ authenticatedPage: page }) => {
            await mockPictureChangeRequest(page, PICTURE_ID);

            await selectFile(detail, NEW_PHOTO);
            await detail.waitForEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogSource.fill('Архив музея');
            await detail.editDialogReason.fill('Нашёлся оригинал');
            const [request] = await Promise.all([
                page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/requests`),
                detail.editDialogConfirm.click(),
            ]);

            expect(request.postDataBuffer()?.toString()).toContain('name="file"; filename="new-photo.jpg"');
            expect(readFormField(request, 'type')).toBe('replace');
            expect(readFormField(request, 'title')).toBe('Новое описание');
            expect(readFormField(request, 'source')).toBe('Архив музея');
            expect(readFormField(request, 'reason')).toBe('Нашёлся оригинал');
        });
    });
});

test.describe('Picture detail — left while a new file is on its way', () => {
    const NEW_CAPTION = 'Новое описание';
    const gallery = '/pictures';
    let detail: PictureDetailPage;
    let answer: () => Promise<void>;

    /** Sends a new file and goes to the gallery; the API replies once `answer` is called. */
    async function leaveBeforeAnswer(
        page: Page,
        isMobile: boolean,
        reply: Parameters<typeof mockPictureReplaceFile>[2],
    ): Promise<void> {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesApi(page);
        detail = await openPicture(page);
        await mockPictureReplaceFile(page, PICTURE_ID, reply);
        const held: Route[] = [];
        await page.route(`**/api/v2/pictures/${PICTURE_ID}/file`, route => {
            held.push(route);
        });
        answer = () => held[0].fallback();

        await selectFile(detail, NEW_PHOTO);
        await detail.waitForEditDialog();
        await detail.editDialogTitle.fill(NEW_CAPTION);
        await detail.editDialogConfirm.click();
        await expect.poll(() => held.length).toBe(1);
        await expect(detail.dialog).toHaveCount(0);

        const layout = new LayoutPage(page);
        await layout.openSidebarOnMobile(isMobile);
        await layout.navItem('Иллюстрации').click();
        await expect(page).toHaveURL(gallery);
        await new PictureGalleryPage(page).waitForReady();
    }

    test('tells there that the file is replaced', async ({ page, isMobile }) => {
        await leaveBeforeAnswer(page, isMobile, { ...PICTURE, title: NEW_CAPTION });

        await answer();

        await expect(getNotification(page, 'success')).toContainText('Файл иллюстрации заменён');
        await expect(page).toHaveURL(gallery);
    });

    test('tells there why the file was refused, with no dialog', async ({ page, isMobile }) => {
        const refusal = 'Подпись слишком короткая. Минимальная длина: 5';
        await leaveBeforeAnswer(page, isMobile, {
            refused: 422,
            type: 'picture-refused',
            details: { errors: { title: [refusal] } },
        });

        await answer();

        await expect(getNotification(page, 'error')).toContainText(`Не удалось заменить файл иллюстрации: ${refusal}`);
        await expect(detail.dialog).toHaveCount(0);
    });

    test('holds the picture for a reader who has come back, and shows the new one', async ({ page, isMobile }) => {
        await leaveBeforeAnswer(page, isMobile, { ...PICTURE, title: NEW_CAPTION });
        await page.goBack();
        await expect(detail.title).toHaveText('Тестовая иллюстрация');
        await detail.openMobileMenu();
        // A change made now would be overwritten by the one on its way.
        await expect(detail.replaceFileAction).toBeDisabled();

        await answer();

        await expect(detail.title).toHaveText(NEW_CAPTION);
        await expect(new LayoutPage(page).titleHeading).toHaveText(NEW_CAPTION);
        await detail.openEditDialog();
        await expect(detail.editDialogTitle).toHaveValue(NEW_CAPTION);
    });
});

test.describe('Picture detail — file replacement by a moderator', () => {
    test('takes effect at once', async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        const detail = await openPicture(page);
        await mockPictureReplaceFile(page, PICTURE_ID, { ...PICTURE, title: 'Новое описание' });

        await selectFile(detail, NEW_PHOTO);
        await detail.waitForEditDialog();
        await expect(detail.editDialogReason).toBeHidden();
        await detail.editDialogTitle.fill('Новое описание');
        const [request] = await Promise.all([
            page.waitForRequest(`**/api/v2/pictures/${PICTURE_ID}/file`),
            detail.editDialogConfirm.click(),
        ]);

        expect(request.postDataBuffer()?.toString()).toContain('name="file"; filename="new-photo.jpg"');
        expect(readFormField(request, 'title')).toBe('Новое описание');
        expect(readFormField(request, 'source')).toBe('Открытка 1912 года');
        await expect(getNotification(page, 'success')).toContainText('Файл иллюстрации заменён');
        await expect(detail.title).toHaveText('Новое описание');
    });
});

async function openPicture(page: Page): Promise<PictureDetailPage> {
    await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
    await refusePictureWrites(page);
    await mockPictureImages(page);
    await mockPictureDetail(page, PICTURE_ID, PICTURE);
    await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
    await mockPicturePending(page, PICTURE_ID);
    const detail = new PictureDetailPage(page);
    await page.goto(`/pictures/${PICTURE_ID}`);
    await detail.waitForReady();
    return detail;
}
