import {
    test,
    expect,
    bypassSsr,
    mockAuthApi,
    mockPictureApprovePending,
    mockPictureApprovePendingNotFound,
    mockPictureCancelPending,
    mockPictureCancelPendingNotFound,
    mockPictureDetail,
    mockPicturePending,
    mockPictureRejectPending,
    mockPictureRejectPendingNotFound,
    mockPictureImages,
    mockPictureUsage,
    mockPicturesEmpty,
    mockPicturesPendingEmpty,
} from '../../fixtures';
import { getNotification, watchForNotification } from '../../helpers/notification';
import { createPictureDto, createPictureRequestDto, mockPictureData, mockUsers } from '../../mocks';
import { PictureDetailPage } from '../../pages/picture-detail.page';
import { PictureRequestDto, PictureRequestType } from '@drevo-web/shared';
import { Locator, Page } from '@playwright/test';

const PICTURE_ID = 42;
const PICTURE = createPictureDto({
    id: PICTURE_ID,
    title: 'Тестовая иллюстрация',
    source: 'Открытка 1912 года',
    width: 1024,
    height: 768,
});
/** The signed-in user, as a request names its author. */
const READER = { id: mockUsers.authenticated.id, name: mockUsers.authenticated.name };
const OTHER_MEMBER = { id: 502, name: 'Другой пользователь' };

const PENDING_TYPES: readonly { type: PictureRequestType; label: string }[] = [
    { type: 'delete', label: 'Удаление иллюстрации' },
    { type: 'edit', label: 'Изменение описания' },
    { type: 'replace', label: 'Замена файла' },
];

test.describe('Picture detail pending banners', () => {
    test('shows cancel button for own pending', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('edit', { requester: READER })]);

        await expect(detail.pendingCancel).toHaveCount(1);
        await expect(detail.pendingAuthor).toHaveCount(0);
    });

    test('shows author name for foreign pending to regular user', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('edit', { requester: OTHER_MEMBER })]);

        await expect(detail.pendingAuthor).toHaveText(OTHER_MEMBER.name);
        await expect(detail.pendingCancel).toHaveCount(0);
        await expect(detail.pendingApprove).toHaveCount(0);
    });

    test('does not take the pending of a namesake for own', async ({ authenticatedPage: page }) => {
        const namesake = { id: 503, name: READER.name };

        const detail = await openPicture(page, [createRequest('edit', { requester: namesake })]);

        await expect(detail.pendingAuthor).toHaveText(READER.name);
        await expect(detail.pendingCancel).toHaveCount(0);
    });

    test('shows moderator actions for foreign pending', async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);

        const detail = await openPicture(page, [createRequest('replace', { title: 'Текст на модерации' })]);

        await expect(detail.pendingApprove).toHaveCount(1);
        await expect(detail.pendingReject).toHaveCount(1);
        await expect(detail.pendingAuthor).toHaveCount(1);
        await expect(detail.pendingNewTitle).toHaveText('Текст на модерации');
    });

    test('shows a source changed alone and the reason', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [
            createRequest('edit', { title: PICTURE.title, source: 'Архив музея', reason: 'Нашёлся оригинал' }),
        ]);

        await expect(detail.pendingTexts).toHaveText('Изменение источника');
        await expect(detail.pendingNewTitle).toHaveCount(0);
        await expect(detail.pendingNewSource).toHaveText('Архив музея');
        await expect(detail.pendingReason).toHaveText('Нашёлся оригинал');
    });

    test('shows a source that changes only its blanks as it is written', async ({ authenticatedPage: page }) => {
        const currentSource = 'Архив музея\nФонд 7';
        const proposedSource = 'Архив  музея Фонд 7';
        const picture = { ...PICTURE, source: currentSource };

        const detail = await openPicture(page, [createRequest('edit', { picture, source: proposedSource })], picture);

        // `toHaveText` collapses blanks, `innerText` returns the ones on the screen.
        await expect.poll(() => detail.source.innerText()).toBe(currentSource);
        await expect.poll(() => detail.pendingNewSource.innerText()).toBe(proposedSource);
    });

    test('renders multiple pending banners from backend', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [
            createRequest('edit', { id: 14, requester: READER }),
            createRequest('replace', { id: 15, title: 'Второй pending' }),
        ]);

        await expect(detail.pendingTexts).toHaveText(['Изменение описания', 'Изменение описания и файла']);
    });

    test('removes own pending banner after cancel refresh', async ({ authenticatedPage: page }) => {
        const own = createRequest('edit', { id: 16, requester: READER });
        const foreign = createRequest('edit', { id: 17 });
        await mockPictureCancelPending(page, 16);
        const detail = await openPicture(page, [own, foreign]);
        await mockPicturePending(page, PICTURE_ID, [foreign]);

        await detail.pendingCancel.click();

        await expect(getNotification(page, 'success')).toContainText('Изменение отменено');
        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(detail.pendingAuthor).toHaveCount(1);
        await expect(detail.pendingCancel).toHaveCount(0);
    });
});

test.describe('Pending banner labels and previews', () => {
    for (const { type, label } of PENDING_TYPES) {
        test(`shows correct label for ${type} pending`, async ({ authenticatedPage: page }) => {
            const detail = await openPicture(page, [createRequest(type)]);

            await expect(detail.pendingTexts).toHaveText(label);
        });
    }

    test('shows image preview for replace pending', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('replace')]);

        await expect(detail.pendingNewImage).toHaveCount(1);
        await expect(detail.pendingNewTitle).toHaveCount(0);
    });

    test('shows title and image preview for replace pending with a new title', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('replace', { title: 'Обновлённый заголовок' })]);

        await expect(detail.pendingNewTitle).toHaveText('Обновлённый заголовок');
        await expect(detail.pendingNewImage).toHaveCount(1);
    });

    test('does not show image preview for edit pending', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('edit')]);

        await expect(detail.pendingNewImage).toHaveCount(0);
        await expect(detail.pendingNewTitle).toHaveCount(1);
    });

    test('does not show title or image preview for delete pending', async ({ authenticatedPage: page }) => {
        const detail = await openPicture(page, [createRequest('delete')]);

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
    test.beforeEach(async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesHistoryEmpty(page);
    });

    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, successMessage, mockSuccess, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: opens pictures history`, async ({ page }) => {
                await mockSuccess(page, 50);
                const detail = await openPicture(page, [createRequest(type, { id: 50 })]);

                await button(detail).click();

                await expect(getNotification(page, 'success')).toContainText(successMessage);
                await expect(page).toHaveURL('/history/pictures');
            });
        }
    }

    test('отклонить: stays on the picture while another foreign pending remains', async ({ page }) => {
        const rejected = createRequest('edit', { id: 60 });
        const remaining = createRequest('edit', { id: 61, requester: OTHER_MEMBER });
        await mockPictureRejectPending(page, 60);
        const detail = await openPicture(page, [rejected, remaining]);
        await mockPicturePending(page, PICTURE_ID, [remaining]);

        await detail.pendingReject.first().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение отклонено');
        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(page).toHaveURL(`/pictures/${PICTURE_ID}`);
    });

    test('принять: opens pictures history even with another foreign pending, since approval clears them all', async ({
        page,
    }) => {
        await mockPictureApprovePending(page, 60);
        const detail = await openPicture(page, [
            createRequest('edit', { id: 60 }),
            createRequest('edit', { id: 61, requester: OTHER_MEMBER }),
        ]);
        await mockPicturePending(page, PICTURE_ID, []);

        await detail.pendingApprove.first().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение одобрено');
        await expect(page).toHaveURL('/history/pictures');
    });
});

test.describe('Moderator pending action returns 404', () => {
    test.beforeEach(async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesHistoryEmpty(page);
    });

    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, mockNotFound, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: shows info notification on 404 and opens pictures history`, async ({
                page,
            }) => {
                await mockNotFound(page, 100);
                const detail = await openPicture(page, [createRequest(type, { id: 100 })]);

                const didErrorAppear = await watchForNotification(page, 'error');
                await button(detail).click();

                await expect(getNotification(page, 'info')).toContainText(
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
            const own = createRequest(type, { id: 200, requester: READER });
            const foreign = createRequest('edit', { id: 201 });
            await mockPictureCancelPendingNotFound(page, 200);
            const detail = await openPicture(page, [own, foreign]);
            await mockPicturePending(page, PICTURE_ID, [foreign]);

            const didErrorAppear = await watchForNotification(page, 'error');
            await detail.pendingCancel.click();

            await expect(getNotification(page, 'info')).toContainText('Решение по этому предложению уже принято');
            expect(await didErrorAppear()).toBe(false);

            await expect(detail.pendingBanners).toHaveCount(1);
        });
    }
});

/** Resolves with the banners on the screen, so a test may mock what the page reads the next time. */
async function openPicture(
    page: Page,
    pending: readonly PictureRequestDto[],
    picture = PICTURE,
): Promise<PictureDetailPage> {
    await bypassSsr(page, `**/pictures/${PICTURE_ID}`);
    await mockPictureImages(page);
    await mockPictureDetail(page, PICTURE_ID, picture);
    await mockPictureUsage(page, PICTURE_ID, mockPictureData.noUsage);
    await mockPicturePending(page, PICTURE_ID, pending);

    const detail = new PictureDetailPage(page);
    await page.goto(`/pictures/${PICTURE_ID}`);
    await detail.waitForReady();
    await expect(detail.pendingBanners).toHaveCount(pending.length);
    return detail;
}

async function mockPicturesHistoryEmpty(page: Page): Promise<void> {
    await mockPicturesPendingEmpty(page);
    await mockPicturesEmpty(page);
}

/** What the API answers for each type: a replacement repeats the texts it leaves alone, a deletion has none. */
const REQUEST_FIELDS: Record<PictureRequestType, Partial<PictureRequestDto>> = {
    edit: { title: 'Новый заголовок', source: PICTURE.source },
    replace: {
        title: PICTURE.title,
        source: PICTURE.source,
        imageUrl: '/images/pending/42_pp7.jpg',
    },
    delete: { title: null, source: null, reason: 'Повтор другой иллюстрации' },
};

/** A request about PICTURE; its author is nobody of `mockUsers` unless a test says so. */
function createRequest(type: PictureRequestType, overrides: Partial<PictureRequestDto> = {}): PictureRequestDto {
    return createPictureRequestDto({ type, picture: PICTURE, ...REQUEST_FIELDS[type], ...overrides });
}
