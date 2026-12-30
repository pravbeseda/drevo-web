import {
    test,
    expect,
    mockPictureDetail,
    mockPictureImages,
    mockPicturePending,
    mockPicturesApi,
    mockPictureUpload,
    mockPictureUsage,
    refusePictureWrites,
} from '../../fixtures';
import { readFormField } from '../../helpers/form-data';
import { getNotification } from '../../helpers/notification';
import { createPictureDto, mockPictureData } from '../../mocks';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { PictureGalleryPage } from '../../pages/picture-gallery.page';
import { PictureUploadPage, UploadedFile } from '../../pages/picture-upload.page';
import { Page, Route } from '@playwright/test';

const NEW_PICTURE = createPictureDto({ id: 777, title: 'Храм в Кижах', source: 'Архив музея', canEdit: true });

const PHOTO: UploadedFile = {
    name: 'kizhi.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
};
const SCREENSHOT: UploadedFile = { name: 'kizhi.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50]) };

test.describe('Picture upload', () => {
    let gallery: PictureGalleryPage;
    let upload: PictureUploadPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockPictureImages(page);
        await mockPicturesApi(page);
        await refusePictureWrites(page);
        await mockPictureDetail(page, NEW_PICTURE.id, NEW_PICTURE);
        await mockPictureUsage(page, NEW_PICTURE.id, mockPictureData.noUsage);
        await mockPicturePending(page, NEW_PICTURE.id);
        gallery = new PictureGalleryPage(page);
        upload = new PictureUploadPage(page);
    });

    async function openGallery(page: Page): Promise<void> {
        await page.goto('/pictures');
        await gallery.waitForReady();
    }

    async function openForm(page: Page): Promise<void> {
        await page.goto('/pictures/new');
        await upload.waitForReady();
    }

    test('leads from the gallery to the page of the new picture, and back to the gallery', async ({
        authenticatedPage: page,
    }) => {
        await mockPictureUpload(page, NEW_PICTURE);
        await openGallery(page);
        await gallery.addPictureAction.click();
        await expect(page).toHaveURL('/pictures/new');
        await expect(page).toHaveTitle(/Новая иллюстрация/);

        await upload.fillIn(PHOTO, 'Храм в Кижах', ' Архив музея ');
        await expect(upload.preview).toBeVisible();
        const [request] = await Promise.all([
            page.waitForRequest(sent => sent.method() === 'POST' && sent.url().endsWith('/api/v2/pictures')),
            upload.submit.click(),
        ]);

        expect(request.postDataBuffer()?.toString()).toContain('name="file"; filename="kizhi.jpg"');
        expect(readFormField(request, 'title')).toBe('Храм в Кижах');
        expect(readFormField(request, 'source')).toBe('Архив музея');
        await expect(page).toHaveURL('/pictures/777');
        await expect(new PictureDetailPage(page).title).toHaveText('Храм в Кижах');
        await expect(getNotification(page, 'success')).toContainText('Иллюстрация загружена');

        await page.goBack();
        await expect(page).toHaveURL('/pictures');
    });

    test('names what is missing and sends nothing', async ({ authenticatedPage: page }) => {
        await openForm(page);

        await upload.submit.click();

        await expect(upload.fileError).toHaveText('Выберите файл');
        await expect(upload.titleError).toHaveText('Минимум 5 символов');
        await expect(upload.sourceError).toHaveText('Укажите источник иллюстрации');
        await expect(upload.fileInput).toBeFocused();
    });

    test('takes a file dropped beside the drop zone', async ({ authenticatedPage: page }) => {
        await openForm(page);

        await upload.dropFile(upload.source, PHOTO);

        await expect(upload.preview).toBeVisible();
    });

    test('opens the new picture even when the code of its page is gone after a release', async ({
        authenticatedPage: page,
    }) => {
        await mockPictureUpload(page, NEW_PICTURE);
        await openForm(page);
        await upload.fillIn(PHOTO, 'Храм в Кижах', 'Архив музея');
        let isLoadedAnew = false;
        page.on('request', request => {
            isLoadedAnew ||= request.isNavigationRequest();
        });
        await page.route('**/chunk-*.js', route => (isLoadedAnew ? route.fallback() : route.abort()));

        await upload.submit.click();

        await expect(new PictureDetailPage(page).title).toHaveText('Храм в Кижах');
        await expect(page).toHaveURL('/pictures/777');
    });

    test('refuses a file that is not a JPEG before anything is sent', async ({ authenticatedPage: page }) => {
        await openForm(page);

        await upload.fileInput.setInputFiles(SCREENSHOT);

        await expect(upload.fileError).toHaveText('Допустимый формат — только JPEG');
        await expect(upload.preview).toBeHidden();
    });

    test('shows a refusal of the server beside its field and keeps the texts', async ({ authenticatedPage: page }) => {
        const refusal = 'Недопустимый формат файла. Разрешён только JPEG';
        await mockPictureUpload(page, {
            refused: 422,
            type: 'picture-refused',
            details: { errors: { file: [refusal], title: ['Подпись слишком короткая. Минимальная длина: 5'] } },
        });
        await openForm(page);
        await upload.fillIn(PHOTO, '« Кижи »', 'Архив музея');

        await upload.submit.click();

        await expect(upload.fileError).toHaveText(refusal);
        await expect(upload.titleError).toHaveText('Подпись слишком короткая. Минимальная длина: 5');
        await expect(upload.title).toHaveValue('« Кижи »');
        await expect(upload.source).toHaveValue('Архив музея');

        await upload.title.fill('Храм в Кижах');
        await expect(upload.titleError).toBeHidden();
    });

    test('sees the upload through when the reader leaves the page', async ({ authenticatedPage: page }) => {
        const held: Route[] = [];
        await page.route('**/api/v2/pictures', route => {
            if (route.request().method() !== 'POST') return route.fallback();
            held.push(route);
            return undefined;
        });
        await openGallery(page);
        await gallery.addPictureAction.click();
        await upload.fillIn(PHOTO, 'Храм в Кижах', 'Архив музея');
        await upload.submit.click();
        await expect.poll(() => held.length).toBe(1);

        await page.goBack();
        await gallery.waitForReady();
        await held[0].fulfill({ status: 201, json: NEW_PICTURE });

        await expect(getNotification(page, 'success')).toContainText('Иллюстрация загружена');
        await expect(page).toHaveURL('/pictures');
    });
});
