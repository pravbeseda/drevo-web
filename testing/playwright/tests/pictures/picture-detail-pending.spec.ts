import {
    test,
    expect,
    bypassSsr,
    mockAuthApi,
    mockPictureApprovePending,
    mockPictureWithdrawPending,
    mockPictureDetail,
    mockPicturePending,
    mockPictureUpdate,
    refusePictureWrites,
    mockPictureImages,
    mockPictureUsage,
    mockPicturesEmpty,
    mockPicturesPendingEmpty,
} from '../../fixtures';
import { getNotification, watchForNotification } from '../../helpers/notification';
import { watchSentMethods } from '../../helpers/sent-methods';
import {
    createPictureDto,
    createPictureRequestDto,
    createPictureShowingPageDto,
    mockPictureData,
    mockUsers,
} from '../../mocks';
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

test.beforeEach(async ({ page }) => {
    await refusePictureWrites(page);
});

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
        await expect(detail.pendingNewTitle).toHaveValue('Текст на модерации');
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
        await mockPictureWithdrawPending(page, 16);
        const detail = await openPicture(page, [own, foreign]);
        await mockPicturePending(page, PICTURE_ID, [foreign]);

        await detail.pendingCancel.click();

        await expect(getNotification(page, 'success')).toContainText('Изменение иллюстрации отменено');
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
    mockDecision: typeof mockPictureApprovePending;
    button: (detail: PictureDetailPage) => Locator;
}[] = [
    {
        label: 'принять',
        successMessage: 'Изменение иллюстрации одобрено',
        mockDecision: mockPictureApprovePending,
        button: detail => detail.pendingApprove,
    },
    {
        label: 'отклонить',
        successMessage: 'Изменение иллюстрации отклонено',
        mockDecision: mockPictureWithdrawPending,
        button: detail => detail.pendingReject,
    },
];

test.describe('Moderator resolves pending', () => {
    test.beforeEach(async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesHistoryEmpty(page);
    });

    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, successMessage, mockDecision, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: opens pictures history`, async ({ page }) => {
                await mockDecision(page, 50);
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
        await mockPictureWithdrawPending(page, 60);
        const detail = await openPicture(page, [rejected, remaining]);
        await mockPicturePending(page, PICTURE_ID, [remaining]);

        await detail.pendingReject.first().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение иллюстрации отклонено');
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

        await expect(getNotification(page, 'success')).toContainText('Изменение иллюстрации одобрено');
        await expect(page).toHaveURL('/history/pictures');
    });

    test('принять: a deletion refused because pages show the picture leaves the request and names them', async ({
        page,
    }) => {
        // The usage stays mocked as empty, so only the refusal can name the pages.
        await mockPictureApprovePending(page, 70, {
            refused: 409,
            type: 'picture-in-use',
            details: {
                articles: [createPictureShowingPageDto({ id: 10, title: 'Свежая статья' })],
                news: [createPictureShowingPageDto({ id: 30, title: 'Свежая новость' })],
            },
        });
        const detail = await openPicture(page, [createRequest('delete', { id: 70 })]);
        await expect(detail.articlesEmpty).toBeVisible();

        await detail.pendingApprove.click();

        await expect(getNotification(page, 'error')).toContainText(
            'Иллюстрация используется в статьях или новостях и не может быть удалена',
        );
        await expect(detail.articleLinks).toHaveText('Свежая статья');
        await expect(detail.newsLinks).toHaveText('Свежая новость');
        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(detail.pendingReject).toBeEnabled();
        await expect(page).toHaveURL(`/pictures/${PICTURE_ID}`);
    });
});

test.describe('Moderator corrects the texts of a request', () => {
    const REQUEST_ID = 80;
    const CORRECTED = { title: 'Заголовок без ошибки', source: 'Архив музея\nФонд 7' };

    test.beforeEach(async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesHistoryEmpty(page);
        await mockPictureApprovePending(page, REQUEST_ID);
    });

    function openRequest(page: Page, title = 'Новый заголовок'): Promise<PictureDetailPage> {
        return openPicture(page, [createRequest('edit', { id: REQUEST_ID, title, source: 'Архив музея' })]);
    }

    test('approves the request and saves the corrected texts over it', async ({ page }) => {
        await mockPictureUpdate(page, PICTURE_ID, { ...PICTURE, ...CORRECTED });
        const detail = await openRequest(page);
        await expect(detail.pendingTexts).toHaveText('Изменение описания и источника');
        const sentMethods = watchSentMethods(page);

        await detail.pendingNewTitle.fill(CORRECTED.title);
        await detail.pendingNewSource.fill(CORRECTED.source);
        const [request] = await Promise.all([
            page.waitForRequest(sent => sent.method() === 'PATCH'),
            detail.pendingApprove.click(),
        ]);

        expect(request.postDataJSON()).toEqual(CORRECTED);
        await expect(getNotification(page, 'success')).toContainText(
            'Изменение иллюстрации одобрено с вашими правками',
        );
        await expect(page).toHaveURL('/history/pictures');
        expect(sentMethods.filter(method => method !== 'GET')).toEqual(['POST', 'PATCH']);
    });

    test('keeps what is typed in one request when another is rejected', async ({ page }) => {
        const other = createRequest('edit', { id: 81, requester: OTHER_MEMBER });
        const corrected = createRequest('edit', { id: REQUEST_ID });
        await mockPictureWithdrawPending(page, other.id);
        const detail = await openPicture(page, [corrected, other]);
        await mockPicturePending(page, PICTURE_ID, [corrected]);

        await detail.pendingNewTitle.first().fill(CORRECTED.title);
        await detail.pendingReject.last().click();

        await expect(getNotification(page, 'success')).toContainText('Изменение иллюстрации отклонено');
        await expect(detail.pendingBanners).toHaveCount(1);
        await expect(detail.pendingNewTitle).toHaveValue(CORRECTED.title);
    });

    test('approves nothing while a corrected text is too short', async ({ page }) => {
        const detail = await openRequest(page);
        const sentMethods = watchSentMethods(page);

        await detail.pendingNewTitle.fill('Вид');
        await detail.pendingApprove.click();

        await expect(detail.pendingNewTitleError).toHaveText('Минимум 5 символов');
        await expect(detail.pendingNewTitle).toBeFocused();
        expect(sentMethods).not.toContain('POST');
    });

    test('gets the corrected texts back when they are refused after the approval', async ({ page }) => {
        await mockPictureUpdate(page, PICTURE_ID, {
            refused: 422,
            type: 'picture-refused',
            details: { errors: { title: ['Подпись не подходит'] } },
        });
        const detail = await openRequest(page);

        await detail.pendingNewTitle.fill(CORRECTED.title);
        await detail.pendingApprove.click();

        await expect(detail.editDialogHeading).toHaveText('Правки к одобренному изменению');
        await expect(detail.editDialogTitle).toHaveValue(CORRECTED.title);
        await expect(detail.editDialogTitleError).toHaveText('Подпись не подходит');

        await detail.editDialogCancel.click();
        await expect(page).toHaveURL('/history/pictures');
    });

    test('sees every line of the texts, as asked for and as typed', async ({ page }) => {
        const longTitle = 'Вид на Кремль с Софийской набережной. '.repeat(12).trim();
        const detail = await openRequest(page, longTitle);
        const heightOf = async (field: Locator): Promise<number> => (await field.boundingBox())?.height ?? 0;

        expect(await detail.textOverflow(detail.pendingNewTitle)).toBe(0);
        const oneLine = await heightOf(detail.pendingNewSource);
        expect(await heightOf(detail.pendingNewTitle)).toBeGreaterThan(oneLine * 2);

        await detail.pendingNewSource.fill('Архив\nФонд 7\nОпись 1\n');

        await expect.poll(() => heightOf(detail.pendingNewSource)).toBeGreaterThan(oneLine * 2);
        expect(await detail.textOverflow(detail.pendingNewSource)).toBe(0);

        await detail.pendingNewTitle.fill('Вид на Кремль');
        await expect.poll(() => heightOf(detail.pendingNewTitle)).toBeCloseTo(oneLine);
    });
});

test.describe('Moderator pending action returns 404', () => {
    test.beforeEach(async ({ page }) => {
        await mockAuthApi(page, mockUsers.moderator);
        await mockPicturesHistoryEmpty(page);
    });

    for (const { type, label: typeLabel } of PENDING_TYPES) {
        for (const { label: actionLabel, mockDecision, button } of MODERATOR_ACTIONS) {
            test(`${typeLabel} — ${actionLabel}: shows info notification on 404 and opens pictures history`, async ({
                page,
            }) => {
                await mockDecision(page, 100, { refused: 404 });
                const detail = await openPicture(page, [createRequest(type, { id: 100 })]);

                const didErrorAppear = await watchForNotification(page, 'error');
                await button(detail).click();

                await expect(getNotification(page, 'info')).toContainText(
                    'Решение по этому изменению иллюстрации уже принято, либо пользователь его отменил',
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
            await mockPictureWithdrawPending(page, 200, { refused: 404 });
            const detail = await openPicture(page, [own, foreign]);
            await mockPicturePending(page, PICTURE_ID, [foreign]);

            const didErrorAppear = await watchForNotification(page, 'error');
            await detail.pendingCancel.click();

            await expect(getNotification(page, 'info')).toContainText(
                'Решение по этому изменению иллюстрации уже принято',
            );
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
