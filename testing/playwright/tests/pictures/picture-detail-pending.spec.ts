import {
    test,
    expect,
    bypassSsr,
    mockAuthApi,
    mockPictureApprovePending,
    mockPictureApprovePendingNotFound,
    mockPictureArticles,
    mockPictureCancelPending,
    mockPictureCancelPendingNotFound,
    mockPictureDetail,
    mockPicturePending,
    mockPictureRejectPending,
    mockPictureRejectPendingNotFound,
    mockPictureImages,
    mockPicturesEmpty,
    mockPicturesPendingEmpty,
} from '../../fixtures';
import { getNotification, watchForNotification } from '../../helpers/notification';
import { createPictureDto, createPicturePendingDto, mockUsers } from '../../mocks';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { PicturePendingDto, PicturePendingType } from '@drevo-web/shared';
import { Locator, Page } from '@playwright/test';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    pic_id: PICTURE_ID,
    pic_title: 'Тестовая иллюстрация',
    pic_user: 'testuser',
    pic_width: 1024,
    pic_height: 768,
});
const PENDING_TYPES: readonly { type: PicturePendingType; label: string }[] = [
    { type: 'delete', label: 'Удаление иллюстрации' },
    { type: 'edit_title', label: 'Изменение описания' },
    { type: 'edit_file', label: 'Замена файла' },
    { type: 'edit_both', label: 'Изменение описания и файла' },
];

test.describe('Picture detail pending banners', () => {
    test('shows cancel button for own pending', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_id: 11,
                pp_pic_id: PICTURE_ID,
                pp_user: mockUsers.authenticated.name,
                pp_title: 'Мой pending',
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(detail.pendingCancel).toHaveCount(1);
        await expect(detail.pendingAuthor).toHaveCount(0);
    });

    test('shows author name for foreign pending to regular user', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_id: 12,
                pp_pic_id: PICTURE_ID,
                pp_user: 'Другой пользователь',
                pp_title: 'Чужой pending',
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingAuthor).toHaveText('Другой пользователь');
        await expect(detail.pendingCancel).toHaveCount(0);
        await expect(detail.pendingApprove).toHaveCount(0);
    });

    test('shows moderator actions for foreign pending', async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_id: 13,
                pp_pic_id: PICTURE_ID,
                pp_user: 'Другой пользователь',
                pp_type: 'edit_both',
                pp_title: 'Текст на модерации',
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingApprove).toHaveCount(1);
        await expect(detail.pendingReject).toHaveCount(1);
        await expect(detail.pendingAuthor).toHaveCount(1);
        await expect(detail.pendingNewTitle).toHaveText('Текст на модерации');
    });

    test('shows a source changed alone and the reason', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_pic_id: PICTURE_ID,
                pp_title: PICTURE.pic_title,
                pic_title: PICTURE.pic_title,
                pp_source: 'Архив музея',
                pp_reason: 'Нашёлся оригинал',
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingTexts).toHaveText('Изменение источника');
        await expect(detail.pendingNewTitle).toHaveCount(0);
        await expect(detail.pendingNewSource).toHaveText('Архив музея');
        await expect(detail.pendingReason).toHaveText('Нашёлся оригинал');
    });

    test('shows a source that changes only its blanks as it is written', async ({ authenticatedPage: page }) => {
        const currentSource = 'Архив музея\nФонд 7';
        const proposedSource = 'Архив  музея Фонд 7';
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, { ...PICTURE, pic_source: currentSource });
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({ pp_pic_id: PICTURE_ID, pic_source: currentSource, pp_source: proposedSource }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        // `toHaveText` collapses blanks, `innerText` returns the ones on the screen.
        await expect.poll(() => detail.source.innerText()).toBe(currentSource);
        await expect.poll(() => detail.pendingNewSource.innerText()).toBe(proposedSource);
    });

    test('renders multiple pending banners from backend', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_id: 14,
                pp_pic_id: PICTURE_ID,
                pp_user: mockUsers.authenticated.name,
                pp_title: 'Первый pending',
            }),
            createPicturePendingDto({
                pp_id: 15,
                pp_pic_id: PICTURE_ID,
                pp_user: 'Другой пользователь',
                pp_type: 'edit_both',
                pp_title: 'Второй pending',
                pp_width: 1200,
                pp_height: 900,
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingBanners).toHaveCount(2);
        await expect(detail.pendingTexts.first()).toContainText('Изменение описания');
        await expect(detail.pendingTexts.nth(1)).toContainText('Изменение описания и файла');
    });

    test('removes own pending banner after cancel refresh', async ({ authenticatedPage: page }) => {
        const pendingItem = createPicturePendingDto({
            pp_id: 16,
            pp_pic_id: PICTURE_ID,
            pp_user: mockUsers.authenticated.name,
            pp_title: 'Нужно отменить',
        });
        let pendingRequestCount = 0;
        let resolveRefreshedPending: (() => void) | undefined;
        const refreshedPending = new Promise<void>(resolve => {
            resolveRefreshedPending = resolve;
        });

        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await page.route(`**/api/pictures/${PICTURE_ID}/pending`, route => {
            const method = route.request().method();
            if (method !== 'GET') return route.fallback();
            pendingRequestCount += 1;
            const items = pendingRequestCount === 1 ? [pendingItem] : [];
            if (pendingRequestCount === 2) {
                resolveRefreshedPending?.();
            }
            return route.fulfill({ json: { success: true, data: { items } } });
        });
        await mockPictureCancelPending(page, 16);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingBanners).toHaveCount(1);
        await Promise.all([
            refreshedPending,
            page.waitForResponse(`**/api/pictures/pending/16/cancel`),
            detail.pendingCancel.click(),
        ]);

        await expect(detail.pendingBanners).toHaveCount(0);
    });
});

test.describe('Pending banner labels and previews', () => {
    for (const { type, label } of PENDING_TYPES) {
        test(`shows correct label for ${type} pending`, async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
            await mockPictureImages(page);
            await mockPictureDetail(page, PICTURE_ID, PICTURE);
            await mockPictureArticles(page, PICTURE_ID, []);
            await mockPicturePending(page, PICTURE_ID, [createPendingByType(type, 30, 'Автор')]);

            const detail = new PictureDetailPage(page);
            await page.goto(`/pictures/${PICTURE_ID}`);
            await detail.waitForReady();

            await expect(detail.pendingTexts.first()).toContainText(label);
        });
    }

    test('shows image preview for edit_file pending', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPendingByType('edit_file', 31, mockUsers.authenticated.name),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingNewImage).toHaveCount(1);
        await expect(detail.pendingNewTitle).toHaveCount(0);
    });

    test('shows title and image preview for edit_both pending', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPicturePendingDto({
                pp_id: 32,
                pp_pic_id: PICTURE_ID,
                pp_user: mockUsers.authenticated.name,
                pp_type: 'edit_both',
                pp_title: 'Обновлённый заголовок',
                pp_width: 1200,
                pp_height: 900,
            }),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingNewTitle).toHaveText('Обновлённый заголовок');
        await expect(detail.pendingNewImage).toHaveCount(1);
    });

    test('does not show image preview for edit_title pending', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [
            createPendingByType('edit_title', 33, mockUsers.authenticated.name),
        ]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingNewImage).toHaveCount(0);
        await expect(detail.pendingNewTitle).toHaveCount(1);
    });

    test('does not show title or image preview for delete pending', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
        await mockPictureImages(page);
        await mockPictureDetail(page, PICTURE_ID, PICTURE);
        await mockPictureArticles(page, PICTURE_ID, []);
        await mockPicturePending(page, PICTURE_ID, [createPendingByType('delete', 34, mockUsers.authenticated.name)]);

        const detail = new PictureDetailPage(page);
        await page.goto(`/pictures/${PICTURE_ID}`);
        await detail.waitForReady();

        await expect(detail.pendingNewImage).toHaveCount(0);
        await expect(detail.pendingNewTitle).toHaveCount(0);
    });
});

// The mocks and the button travel with the action so the test bodies stay branch-free.
const MODERATOR_ACTIONS: readonly {
    label: string;
    successMessage: string;
    mockSuccess: (page: Page, pendingId: number) => Promise<void>;
    mockNotFound: (page: Page, pendingId: number) => Promise<void>;
    button: (detail: PictureDetailPage) => Locator;
}[] = [
    {
        label: 'принять',
        successMessage: 'Изменение одобрено',
        mockSuccess: mockPictureApprovePending,
        mockNotFound: mockPictureApprovePendingNotFound,
        button: detail => detail.pendingApprove,
    },
    {
        label: 'отклонить',
        successMessage: 'Изменение отклонено',
        mockSuccess: mockPictureRejectPending,
        mockNotFound: mockPictureRejectPendingNotFound,
        button: detail => detail.pendingReject,
    },
];

test.describe('Moderator resolves pending', () => {
    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, successMessage, mockSuccess, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: opens pictures history`, async ({ page }) => {
                const PENDING_ID = 50;
                const pendingItem = createPendingByType(type, PENDING_ID, 'Другой пользователь');

                await mockSuccess(page, PENDING_ID);
                await mockPicturesHistoryEmpty(page);

                const detail = await setupPageWithDynamicPending(page, [pendingItem], [], {
                    asModerator: true,
                });
                await expect(detail.pendingBanners).toHaveCount(1);

                await button(detail).click();

                const successNotification = getNotification(page, 'success');
                await expect(successNotification).toContainText(successMessage);
                await expect(page).toHaveURL('/history/pictures');
            });
        }
    }

    test('отклонить: stays on the picture while another foreign pending remains', async ({ page }) => {
        const rejected = createPendingByType('edit_title', 60, 'Другой пользователь');
        const remaining = createPendingByType('edit_title', 61, 'Третий пользователь');

        await mockPictureRejectPending(page, 60);

        const detail = await setupPageWithDynamicPending(page, [rejected, remaining], [remaining], {
            asModerator: true,
        });
        await expect(detail.pendingBanners).toHaveCount(2);

        await detail.pendingReject.first().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение отклонено');
        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(page).toHaveURL(`/pictures/${PICTURE_ID}`);
    });

    test('принять: opens pictures history even with another foreign pending, since approval clears them all', async ({
        page,
    }) => {
        const approved = createPendingByType('edit_title', 60, 'Другой пользователь');
        const sibling = createPendingByType('edit_title', 61, 'Третий пользователь');

        await mockPictureApprovePending(page, 60);
        await mockPicturesHistoryEmpty(page);

        const detail = await setupPageWithDynamicPending(page, [approved, sibling], [], {
            asModerator: true,
        });
        await expect(detail.pendingBanners).toHaveCount(2);

        await detail.pendingApprove.first().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение одобрено');
        await expect(page).toHaveURL('/history/pictures');
    });
});

test.describe('Moderator pending action returns 404', () => {
    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, mockNotFound, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: shows info notification on 404 and opens pictures history`, async ({
                page,
            }) => {
                const PENDING_ID = 100;
                const pendingItem = createPendingByType(type, PENDING_ID, 'Другой пользователь');

                await mockNotFound(page, PENDING_ID);
                await mockPicturesHistoryEmpty(page);

                const detail = await setupPageWithDynamicPending(page, [pendingItem], [], {
                    asModerator: true,
                });
                await expect(detail.pendingBanners).toHaveCount(1);

                const didErrorAppear = await watchForNotification(page, 'error');
                await button(detail).click();

                const infoNotification = getNotification(page, 'info');
                await expect(infoNotification).toContainText(
                    'Решение по этому предложению уже принято, либо пользователь отменил предложение',
                );
                expect(await didErrorAppear()).toBe(false);

                await expect(page).toHaveURL('/history/pictures');
            });
        }
    }
});

test.describe('User cancel pending returns 404', () => {
    for (const { type, label: typeLabel } of PENDING_TYPES) {
        test(`${typeLabel}: shows info notification and removes banner on 404`, async ({ authenticatedPage: page }) => {
            const PENDING_ID_CANCEL = 200;
            const PENDING_ID_OTHER = 201;

            const cancelPending = createPendingByType(type, PENDING_ID_CANCEL, mockUsers.authenticated.name);
            const otherPending = createPicturePendingDto({
                pp_id: PENDING_ID_OTHER,
                pp_pic_id: PICTURE_ID,
                pp_user: 'Другой пользователь',
                pp_type: 'edit_title',
                pp_title: 'Чужой pending',
            });

            await mockPictureCancelPendingNotFound(page, PENDING_ID_CANCEL);

            const detail = await setupPageWithDynamicPending(page, [cancelPending, otherPending], [otherPending]);
            await expect(detail.pendingBanners).toHaveCount(2);

            const didErrorAppear = await watchForNotification(page, 'error');
            await detail.pendingCancel.click();

            const infoNotification = getNotification(page, 'info');
            await expect(infoNotification).toContainText('Решение по этому предложению уже принято');
            expect(await didErrorAppear()).toBe(false);

            await expect(detail.pendingBanners).toHaveCount(1);
        });
    }
});

async function setupPageWithDynamicPending(
    page: Page,
    initialPending: readonly PicturePendingDto[],
    refreshedPending: readonly PicturePendingDto[],
    options?: { asModerator?: boolean },
): Promise<PictureDetailPage> {
    if (options?.asModerator) {
        await mockAuthApi(page, mockUsers.moderator);
    }
    await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
    await mockPictureImages(page);
    await mockPictureDetail(page, PICTURE_ID, PICTURE);
    await mockPictureArticles(page, PICTURE_ID, []);

    let pendingRequestCount = 0;
    await page.route(`**/api/pictures/${PICTURE_ID}/pending`, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        pendingRequestCount += 1;
        const items = pendingRequestCount === 1 ? initialPending : refreshedPending;
        return route.fulfill({ json: { success: true, data: { items } } });
    });

    const detail = new PictureDetailPage(page);
    await page.goto(`/pictures/${PICTURE_ID}`);
    await detail.waitForReady();
    return detail;
}

async function mockPicturesHistoryEmpty(page: Page): Promise<void> {
    await mockPicturesPendingEmpty(page);
    await mockPicturesEmpty(page);
}

function createPendingByType(type: PicturePendingType, ppId: number, user: string): PicturePendingDto {
    return createPicturePendingDto({
        pp_id: ppId,
        pp_pic_id: PICTURE_ID,
        pp_user: user,
        pp_type: type,
        pp_title: type === 'delete' || type === 'edit_file' ? null : 'Новый заголовок',
        pp_width: type === 'edit_file' || type === 'edit_both' ? 1200 : null,
        pp_height: type === 'edit_file' || type === 'edit_both' ? 900 : null,
    });
}
