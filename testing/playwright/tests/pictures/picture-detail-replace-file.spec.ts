import {
    test,
    expect,
    mockPictureDetail,
    mockPictureUsage,
    mockPicturePending,
    mockPictureReplaceFile,
    mockPictureReplaceFilePending,
    mockPictureReplaceFileError,
    mockPictureImages,
    bypassSsr,
} from '../../fixtures';
import { createPictureDto, createPictureV1Dto, mockPictureData } from '../../mocks';
import { getNotification } from '../../helpers/notification';
import { PictureDetailPage } from '../../pages/picture-detail.page';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    id: PICTURE_ID,
    title: 'Тестовая иллюстрация',
    source: 'Открытка 1912 года',
    width: 1024,
    height: 768,
});

/** Minimal buffer — mimeType determines file.type, not magic bytes */
const JPEG_BUFFER = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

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
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
        await mockPicturePending(page, PICTURE_ID);
        // Also where nothing should be sent, so that a broken scenario writes to no live backend.
        await mockPictureReplaceFilePending(page, PICTURE_ID);
        detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();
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
            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });

            await expect(detail.editDialogHeading).toBeVisible();
            await expect(detail.editDialogPreview).toBeVisible();
            await expect(detail.editDialogTitle).toHaveValue('Тестовая иллюстрация');
            await expect(detail.editDialogSource).toHaveValue('Открытка 1912 года');
        });

        test('closes dialog on cancel without uploading', async ({ authenticatedPage: page }) => {
            const sent: string[] = [];
            page.on('request', request => sent.push(request.method()));

            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });

            await detail.editDialogCancel.click();

            await expect(detail.editDialogHeading).toBeHidden();
            expect(sent).not.toContain('POST');
            const notification = getNotification(page);
            await expect(notification).toBeHidden();
        });
    });

    test.describe('Upload', () => {
        test('successful upload by moderator shows success notification', async ({ authenticatedPage: page }) => {
            const updatedPicture = createPictureV1Dto({ pic_id: PICTURE_ID, pic_title: 'Новое описание' });
            await mockPictureReplaceFile(page, PICTURE_ID, updatedPicture);

            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });

            await detail.waitForEditDialog();
            await detail.editDialogTitle.clear();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogConfirm.click();

            const notification = getNotification(page, 'success');
            await expect(notification).toContainText('Файл заменён');
        });

        test('pending upload shows info notification', async ({ authenticatedPage: page }) => {
            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });

            await detail.editDialogConfirm.click();

            const notification = getNotification(page, 'info');
            await expect(notification).toContainText('Изменение отправлено на модерацию');
        });

        test('upload error shows error notification', async ({ authenticatedPage: page }) => {
            await mockPictureReplaceFileError(page, PICTURE_ID);

            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });

            await detail.editDialogConfirm.click();

            const notification = getNotification(page, 'error').filter({
                hasText: 'Не удалось заменить файл',
            });
            await expect(notification).toBeVisible();
        });

        test('sends the file and the texts in FormData', async ({ authenticatedPage: page }) => {
            await selectFile(detail, {
                name: 'new-photo.jpg',
                mimeType: 'image/jpeg',
                buffer: JPEG_BUFFER,
            });
            await detail.waitForEditDialog();
            await detail.editDialogTitle.fill('Новое описание');
            await detail.editDialogSource.fill('Архив музея');
            await detail.editDialogReason.fill('Нашёлся оригинал');
            const [request] = await Promise.all([
                page.waitForRequest(`**/api/pictures/${PICTURE_ID}/file`),
                detail.editDialogConfirm.click(),
            ]);

            const body = request.postDataBuffer()?.toString('utf8') ?? '';
            const field = (name: string): string | undefined =>
                new RegExp(`name="${name}"\\r\\n\\r\\n(.*)\\r\\n`).exec(body)?.[1];
            expect(body).toContain('name="file"; filename="new-photo.jpg"');
            expect(field('pic_title')).toBe('Новое описание');
            expect(field('pic_source')).toBe('Архив музея');
            expect(field('pp_reason')).toBe('Нашёлся оригинал');
        });
    });
});
