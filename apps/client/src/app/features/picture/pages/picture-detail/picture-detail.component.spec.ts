import { AuthService } from '../../../../services/auth/auth.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { PictureService } from '../../../../services/pictures/picture.service';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PictureDetailComponent } from './picture-detail.component';
import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { LoggerService, NotificationService, SKIP_ERROR_NOTIFICATION, WINDOW } from '@drevo-web/core';
import {
    Picture,
    PictureChangeErrors,
    PictureDecisionOutcome,
    PictureDeletionOutcome,
    PictureEdit,
    PictureEditOutcome,
    PicturePending,
    PictureUsage,
} from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { ModalService } from '@drevo-web/ui/modal';
import { createComponentFactory, mockProvider, Spectator, SpyObject } from '@ngneat/spectator/jest';
import { BehaviorSubject, defer, EMPTY, NEVER, Observable, of, Subject, switchMap, throwError } from 'rxjs';

const mockPicture: Picture = {
    id: 42,
    title: 'Вид на Кремль',
    source: 'Открытка 1912 года',
    user: 'Иванов И.И.',
    date: new Date('2025-03-15'),
    width: 1920,
    height: 1280,
    imageUrl: '/images/0000/0042.jpg',
    thumbnailUrl: '/images/thumbs/0000/0042.jpg',
    canEdit: false,
};

/** As a moderator always sees it, and its uploader on the first day. */
const editablePicture: Picture = { ...mockPicture, canEdit: true };

const mockUsage: PictureUsage = {
    articles: [
        { id: 10, title: 'Москва' },
        { id: 20, title: 'Достопримечательности' },
    ],
    news: [],
};

const unusedUsage: PictureUsage = { articles: [], news: [] };

const newsOnlyUsage: PictureUsage = { articles: [], news: [{ id: 1328, title: 'Открытие выставки' }] };

const mockEditableUser = createMockUser({
    id: 1,
    login: 'editor',
    name: 'Editor',
    email: 'editor@test.com',
    role: 'user',
    permissions: { canEdit: true, canModerate: false, canAdmin: false },
});

const mockReadonlyUser = createMockUser({
    id: 2,
    login: 'guest',
    name: 'Guest',
    email: 'guest@test.com',
    role: 'guest',
    permissions: { canEdit: false, canModerate: false, canAdmin: false },
});

const mockWriteText = jest.fn().mockResolvedValue(undefined);
const mockGetSelection = jest.fn();
const mockWindow = {
    navigator: { clipboard: { writeText: mockWriteText } },
    getSelection: mockGetSelection,
} as unknown as Window;

function createPending(overrides: Partial<PicturePending> = {}): PicturePending {
    return {
        id: 1,
        type: 'edit',
        picture: mockPicture,
        title: 'Новый заголовок',
        source: undefined,
        reason: undefined,
        imageUrl: undefined,
        requester: { id: mockEditableUser.id, name: mockEditableUser.name },
        date: new Date('2025-03-11T10:00:00Z'),
        ...overrides,
    };
}

const anotherRequester = { id: 7, name: 'Другой пользователь' };

const mockEdit: PictureEdit = {
    title: 'Новое описание',
    source: 'Архив музея',
    reason: 'Нашёлся оригинал',
};

/** What the dialog gives when it asks for no reason. */
const mockDirectEdit: PictureEdit = { ...mockEdit, reason: undefined };

const noErrors: PictureChangeErrors = { title: undefined, source: undefined, reason: undefined, other: undefined };

const moderatorUser = createMockUser({
    id: 3,
    login: 'moderator',
    name: 'Moderator',
    email: 'moderator@test.com',
    role: 'moder',
    permissions: { canEdit: true, canModerate: true, canAdmin: false },
});

function createValidFile(size = 100 * 1024): File {
    return new File([new ArrayBuffer(size)], 'photo.jpg', { type: 'image/jpeg' });
}

function createMockFileList(file: File): FileList {
    return Object.assign([file], {
        item: (i: number) => (i === 0 ? file : null),
        length: 1,
    });
}

function triggerFileSelect(s: Spectator<PictureDetailComponent>, file: File): void {
    s.detectChanges();
    const input = s.query<HTMLInputElement>('[data-testid="detail-file-input"]');
    expect(input).toBeTruthy();

    Object.defineProperty(input, 'files', { value: createMockFileList(file), configurable: true });
    input?.dispatchEvent(new Event('change'));
}

function mockObjectUrls(): void {
    globalThis.URL.createObjectURL = jest.fn().mockReturnValue('blob:preview-url');
    globalThis.URL.revokeObjectURL = jest.fn();
}

const changedPictureSubject = new Subject<Picture>();
const requestedChangeSubject = new Subject<number>();
const sendingPictures = signal<ReadonlySet<number>>(new Set());

/** With a page that takes its time to open. */
const slowRouterProvider = provideRouter([{ path: 'slow', resolve: { data: () => NEVER }, children: [] }]);

/** As the service answers: whatever shows the picture hears of the change first. */
function changed(picture: Picture): Observable<PictureEditOutcome> {
    return defer(() => {
        changedPictureSubject.next(picture);
        return of<PictureEditOutcome>({ status: 'changed' });
    });
}

/** `changed`, for a change or a deletion of the first picture that waits for a moderator. */
function requested(): Observable<{ readonly status: 'requested' }> {
    return defer(() => {
        requestedChangeSubject.next(mockPicture.id);
        return of({ status: 'requested' } as const);
    });
}

describe('PictureDetailComponent', () => {
    let spectator: Spectator<PictureDetailComponent>;
    let pictureService: jest.Mocked<PictureService>;

    beforeEach(() => sendingPictures.set(new Set()));

    function lastDialogData(): unknown {
        return spectator.inject(ModalService).open.mock.lastCall?.[1]?.data;
    }

    function mockLogger(): MockLoggerService['mockLogger'] {
        return (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;
    }

    describe('with picture data', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(of(mockUsage)),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                    updatePicture: jest.fn(),
                    replaceFile: jest.fn(),
                    requestEdit: jest.fn(),
                    deletePicture: jest.fn(),
                    requestDeletion: jest.fn(),
                    withdrawPending: jest.fn(),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                {
                    provide: AuthService,
                    useValue: { user$: of(mockEditableUser) },
                },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: mockPicture }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            jest.clearAllMocks();
            spectator = createComponent();
            pictureService = spectator.inject(PictureService);
            pictureService.getPictureUsage.mockReturnValue(of(mockUsage));
            pictureService.getPicturePending.mockReturnValue(of([]));
        });

        it('should create', () => {
            expect(spectator.component).toBeTruthy();
        });

        it('should display picture title', () => {
            spectator.detectChanges();
            const title = spectator.query('[data-testid="detail-title"]');
            expect(title).toBeTruthy();
            expect(title?.textContent?.trim()).toBe('Вид на Кремль');
        });

        it('should display the source', () => {
            spectator.detectChanges();
            expect(spectator.query('[data-testid="detail-source"]')).toHaveExactTrimmedText('Открытка 1912 года');
        });

        it('should display image with correct src and alt', () => {
            spectator.detectChanges();
            const img = spectator.query('[data-testid="detail-image"] img') as HTMLImageElement;
            expect(img?.src).toContain('/images/0000/0042.jpg');
            expect(img?.alt).toBe('Вид на Кремль');
        });

        it('should display author name', () => {
            spectator.detectChanges();
            const author = spectator.query('[data-testid="detail-author"]');
            expect(author).toBeTruthy();
            expect(author?.textContent?.trim()).toBe('Иванов И.И.');
        });

        it('should offer the uploader profile from the name', () => {
            spectator.detectChanges();
            expect(
                spectator.query(UserLinkComponent, { parentSelector: '[data-testid="detail-author"]' })?.name(),
            ).toBe('Иванов И.И.');
        });

        it('should display dimensions', () => {
            spectator.detectChanges();
            const dims = spectator.query('[data-testid="detail-dimensions"]');
            expect(dims).toBeTruthy();
            expect(dims?.textContent?.trim()).toBe('1920 × 1280 px');
        });

        it('should open lightbox on image click', () => {
            spectator.detectChanges();
            const lightbox = spectator.inject(PictureLightboxService);
            spectator.click('[data-testid="detail-image"]');
            expect(lightbox.openWithPicture).toHaveBeenCalledWith(mockPicture);
        });

        it('should copy insert code to clipboard', () => {
            spectator.detectChanges();
            spectator.component.copyInsertCode();
            expect(mockWriteText).toHaveBeenCalledWith('@42@');
        });

        it('should load the usage of the picture', () => {
            spectator.detectChanges();
            expect(pictureService.getPictureUsage).toHaveBeenCalledWith(42);
        });

        it('should load pending changes for the picture', () => {
            spectator.detectChanges();
            expect(pictureService.getPicturePending).toHaveBeenCalledWith(42);
        });

        it('should display article links', () => {
            spectator.detectChanges();
            const links = spectator.queryAll('[data-testid="detail-article-link"]');
            expect(links).toHaveLength(2);
            expect(links[0].textContent?.trim()).toBe('Москва');
            expect(links[1].textContent?.trim()).toBe('Достопримечательности');
        });

        it('should link articles to correct routes', () => {
            spectator.detectChanges();
            const links = spectator.queryAll<HTMLAnchorElement>('[data-testid="detail-article-link"]');
            expect(links[0].getAttribute('href')).toBe('/articles/10');
            expect(links[1].getAttribute('href')).toBe('/articles/20');
        });

        it('should show empty state when no articles', () => {
            pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
            spectator.detectChanges();
            const empty = spectator.query('[data-testid="detail-articles-empty"]');
            expect(empty).toBeTruthy();
            expect(empty?.textContent?.trim()).toBe('Нет');
        });

        it('should show error state when the usage fails to load', () => {
            pictureService.getPictureUsage.mockReturnValue(throwError(() => new Error('Network error')));
            spectator.detectChanges();
            const error = spectator.query('[data-testid="detail-articles-error"]');
            expect(error).toBeTruthy();
            expect(error?.textContent?.trim()).toBe('Не удалось загрузить');
            expect(spectator.element).not.toHaveText('Используется в новостях');
        });

        it('should show one spinner while the usage is loading', () => {
            pictureService.getPictureUsage.mockReturnValue(NEVER);
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-articles-loading"]')).toExist();
            expect(spectator.query('[data-testid="detail-articles-error"]')).toBeNull();
            expect(spectator.element).not.toHaveText('Используется в новостях');
        });

        it('should not mention news when none show the picture', () => {
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-news"]')).toBeNull();
            expect(spectator.element).not.toHaveText('Используется в новостях');
        });

        it('should name the news beside the articles', () => {
            pictureService.getPictureUsage.mockReturnValue(
                of({ articles: mockUsage.articles, news: newsOnlyUsage.news }),
            );
            spectator.detectChanges();

            expect(spectator.queryAll('[data-testid="detail-article-link"]')).toHaveLength(2);
            expect(spectator.queryAll('[data-testid="detail-news-link"]')).toHaveLength(1);
        });

        it('should name the news that alone show the picture', () => {
            pictureService.getPictureUsage.mockReturnValue(of(newsOnlyUsage));
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-articles-empty"]')).toHaveExactTrimmedText('Нет');
            expect(spectator.element).toHaveText('Используется в новостях');
            const link = spectator.query('[data-testid="detail-news-link"]');
            expect(link).toHaveExactTrimmedText('Открытие выставки');
            expect(link).toHaveAttribute('href', '/news/1328');
        });

        describe('pending banners', () => {
            it('should render all pending banners returned by backend', () => {
                pictureService.getPicturePending.mockReturnValue(
                    of([
                        createPending({ id: 1, title: 'Первый pending' }),
                        createPending({
                            id: 2,
                            requester: anotherRequester,
                            title: 'Второй pending',
                            type: 'replace',
                            imageUrl: '/images/pending/42_pp2.jpg',
                        }),
                        createPending({
                            id: 3,
                            requester: { id: 8, name: 'Третий пользователь' },
                            title: undefined,
                            type: 'delete',
                        }),
                    ]),
                );

                spectator.detectChanges();

                const labels = spectator.queryAll('[data-testid="pending-banner-text"]');
                expect(labels.map(label => label.textContent?.trim())).toEqual([
                    'Изменение описания',
                    'Изменение описания и файла',
                    'Удаление иллюстрации',
                ]);
            });

            it('should show cancel button for own pending', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));

                spectator.detectChanges();

                expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeTruthy();
                expect(spectator.query('[data-testid="pending-banner-author"]')).toBeNull();
            });

            it('should show author for foreign pending to regular user', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending({ requester: anotherRequester })]));

                spectator.detectChanges();

                expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Другой пользователь');
                expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
                expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeNull();
            });

            it('should show the author, not a cancel button, for the pending of a namesake', () => {
                pictureService.getPicturePending.mockReturnValue(
                    of([createPending({ requester: { ...anotherRequester, name: mockEditableUser.name } })]),
                );

                spectator.detectChanges();

                expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Editor');
                expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
            });

            it('should open lightbox with the picture as the request would make it', () => {
                const lightbox = spectator.inject(PictureLightboxService);
                const pending = createPending({
                    type: 'replace',
                    imageUrl: '/images/pending/42_pp1.jpg',
                });
                pictureService.getPicturePending.mockReturnValue(of([pending]));

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-new-image"]');

                expect(lightbox.openWithPicture).toHaveBeenCalledWith({
                    ...mockPicture,
                    title: 'Новый заголовок',
                    user: 'Editor',
                    date: pending.date,
                    imageUrl: '/images/pending/42_pp1.jpg',
                    thumbnailUrl: '/images/pending/42_pp1.jpg',
                    canEdit: false,
                });
            });

            it('should open lightbox with the title the picture has when the request leaves it', () => {
                const lightbox = spectator.inject(PictureLightboxService);
                pictureService.getPicturePending.mockReturnValue(
                    of([
                        createPending({
                            type: 'replace',
                            title: undefined,
                            imageUrl: '/images/pending/42_pp1.jpg',
                        }),
                    ]),
                );

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-new-image"]');

                expect(lightbox.openWithPicture).toHaveBeenCalledWith(
                    expect.objectContaining({ id: 42, title: 'Вид на Кремль' }),
                );
            });

            it('should cancel own pending and load the requests again', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.withdrawPending.mockReturnValue(of({ status: 'done' }));
                const notification = spectator.inject(NotificationService);
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(pictureService.withdrawPending).toHaveBeenCalledWith(1);
                expect(notification.success).toHaveBeenCalledWith('Изменение иллюстрации отменено');
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
            });

            it('should show info notification on cancel 404 and reload page', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.withdrawPending.mockReturnValue(
                    throwError(() => new HttpErrorResponse({ status: 404 })),
                );
                const notification = spectator.inject(NotificationService);
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(notification.info).toHaveBeenCalledWith('Решение по этому изменению иллюстрации уже принято');
                expect(notification.error).not.toHaveBeenCalled();
                expect(router.navigateByUrl).toHaveBeenCalledWith('/', { skipLocationChange: true });
            });

            it('should show error notification on cancel generic error', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.withdrawPending.mockReturnValue(
                    throwError(() => new HttpErrorResponse({ status: 500 })),
                );
                const notification = spectator.inject(NotificationService);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(notification.error).toHaveBeenCalledWith('Не удалось отменить изменение иллюстрации');
                expect(notification.info).not.toHaveBeenCalled();
            });

            it('should keep page working when pending loading fails', () => {
                pictureService.getPicturePending.mockReturnValue(throwError(() => new Error('Pending failed')));

                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(0);
                expect(spectator.query('[data-testid="detail-title"]')).toHaveText('Вид на Кремль');
            });

            it('should show the requests as they are after a change, whatever load was still on its way', () => {
                const firstLoad = new Subject<readonly PicturePending[]>();
                pictureService.getPicturePending
                    .mockReturnValueOnce(firstLoad)
                    .mockReturnValueOnce(of([createPending()]));
                spectator.inject(ModalService).open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(requested());
                spectator.detectChanges();

                spectator.click('[data-testid="detail-title"]');
                firstLoad.next([]);
                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);
            });

            it('should keep the banners, and leave the toast to the change, when loading them again fails', () => {
                pictureService.getPicturePending
                    .mockReturnValueOnce(of([createPending({ requester: anotherRequester })]))
                    .mockReturnValueOnce(throwError(() => new Error('Pending failed')));
                spectator.inject(ModalService).open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(requested());
                spectator.detectChanges();

                spectator.click('[data-testid="detail-title"]');
                spectator.detectChanges();

                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
                const context = pictureService.getPicturePending.mock.lastCall?.[1];
                expect(context?.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);
            });
        });

        describe('text editing', () => {
            let modalService: jest.Mocked<ModalService>;
            let notification: SpyObject<NotificationService>;

            beforeEach(() => {
                modalService = spectator.inject(ModalService);
                modalService.open.mockReturnValue(of(undefined));
                notification = spectator.inject(NotificationService);
                spectator.detectChanges();
            });

            it.each(['detail-title', 'detail-source'])('should open the dialog from %s', testId => {
                spectator.click(`[data-testid="${testId}"]`);

                expect(modalService.open).toHaveBeenCalledWith(
                    expect.any(Function),
                    expect.objectContaining({
                        data: {
                            heading: 'Изменение описания',
                            confirmLabel: 'Сохранить',
                            previewUrl: '/images/0000/0042.jpg',
                            title: 'Вид на Кремль',
                            source: 'Открытка 1912 года',
                            reason: undefined,
                            asksReason: true,
                            errors: noErrors,
                        },
                        disableClose: true,
                    }),
                );
            });

            it('should leave a text selected with the mouse alone', () => {
                mockGetSelection.mockReturnValueOnce({ isCollapsed: false });

                spectator.click('[data-testid="detail-source"]');

                expect(modalService.open).not.toHaveBeenCalled();
            });

            it('should open the dialog from the keyboard', () => {
                spectator.dispatchKeyboardEvent('[data-testid="detail-title"]', 'keydown', 'Enter');

                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should not save when the dialog is cancelled', () => {
                spectator.click('[data-testid="detail-title"]');

                expect(pictureService.requestEdit).not.toHaveBeenCalled();
            });

            it('should not save texts nobody has changed', () => {
                modalService.open.mockReturnValue(
                    of({ title: mockPicture.title, source: mockPicture.source, reason: 'Просто так' }),
                );

                spectator.click('[data-testid="detail-title"]');

                expect(pictureService.requestEdit).not.toHaveBeenCalled();
                expect(notification.error).not.toHaveBeenCalled();
            });

            it('should send a source changed alone', () => {
                const edit = { ...mockEdit, title: mockPicture.title };
                modalService.open.mockReturnValue(of(edit));
                pictureService.requestEdit.mockReturnValue(requested());

                spectator.click('[data-testid="detail-title"]');

                expect(pictureService.requestEdit).toHaveBeenCalledWith(42, edit);
                expect(pictureService.updatePicture).not.toHaveBeenCalled();
            });

            it('should keep the texts and reload the requests after a request', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(requested());

                spectator.click('[data-testid="detail-title"]');
                spectator.detectChanges();

                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Вид на Кремль');
                expect(notification.info).toHaveBeenCalledWith('Изменение иллюстрации отправлено на модерацию');
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            it('should give the typed texts back with what was refused', () => {
                const errors = { ...noErrors, title: 'Описание слишком короткое' };
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.requestEdit.mockReturnValue(of({ status: 'refused', errors }));

                spectator.click('[data-testid="detail-title"]');

                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toMatchObject({ ...mockEdit, asksReason: true, errors });
                expect(notification.error).not.toHaveBeenCalled();
                expect(mockLogger().warn).toHaveBeenCalledWith(
                    'Picture change refused',
                    expect.objectContaining({ id: 42, errors }),
                );
            });

            it('should not repeat an earlier refusal when the next try fails', () => {
                const secondEdit = { ...mockEdit, title: 'Вид на Кремль зимой' };
                modalService.open
                    .mockReturnValueOnce(of(mockEdit))
                    .mockReturnValueOnce(of(secondEdit))
                    .mockReturnValueOnce(of(undefined));
                pictureService.requestEdit
                    .mockReturnValueOnce(of({ status: 'refused', errors: { ...noErrors, title: 'Мало' } }))
                    .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

                spectator.click('[data-testid="detail-title"]');

                expect(modalService.open).toHaveBeenCalledTimes(3);
                expect(lastDialogData()).toMatchObject({ ...secondEdit, errors: noErrors });
            });

            it('should give the typed texts back when saving fails', () => {
                const failure = new HttpErrorResponse({ status: 500 });
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.requestEdit.mockReturnValue(throwError(() => failure));

                spectator.click('[data-testid="detail-title"]');

                expect(mockLogger().error).toHaveBeenCalledWith('Failed to edit picture', failure);
                expect(notification.error).toHaveBeenCalledWith('Не удалось изменить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toMatchObject({ ...mockEdit, errors: noErrors });
            });

            it.each([
                ['the picture is gone', 404],
                ['the reader is signed out', 401],
            ])('should not ask again when %s', (_reason, status) => {
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.requestEdit.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

                spectator.click('[data-testid="detail-title"]');

                expect(notification.error).toHaveBeenCalledWith('Не удалось изменить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should not open a dialog while a change to the picture is on its way', () => {
                sendingPictures.set(new Set([42]));

                spectator.click('[data-testid="detail-title"]');
                expect(modalService.open).not.toHaveBeenCalled();

                sendingPictures.set(new Set([43]));
                spectator.click('[data-testid="detail-title"]');
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });
        });

        describe('file replacement', () => {
            let modalService: jest.Mocked<ModalService>;
            let notification: SpyObject<NotificationService>;

            beforeEach(() => {
                mockObjectUrls();
                modalService = spectator.inject(ModalService);
                notification = spectator.inject(NotificationService);
            });

            it('should show error for non-JPEG file', () => {
                const pngFile = new File([new ArrayBuffer(100)], 'photo.png', { type: 'image/png' });

                triggerFileSelect(spectator, pngFile);

                expect(notification.error).toHaveBeenCalledWith('Допустимый формат — только JPEG');
            });

            it('should show error for file exceeding 500KB', () => {
                const largeFile = createValidFile(501 * 1024);

                triggerFileSelect(spectator, largeFile);

                expect(notification.error).toHaveBeenCalledWith('Максимальный размер файла — 500 КБ');
            });

            it('should open dialog for valid file', () => {
                modalService.open.mockReturnValue(of(undefined));

                triggerFileSelect(spectator, createValidFile());

                expect(modalService.open).toHaveBeenCalledWith(
                    expect.any(Function),
                    expect.objectContaining({
                        data: {
                            heading: 'Замена файла',
                            confirmLabel: 'Заменить',
                            previewUrl: 'blob:preview-url',
                            title: 'Вид на Кремль',
                            source: 'Открытка 1912 года',
                            reason: undefined,
                            asksReason: true,
                            errors: noErrors,
                        },
                        disableClose: true,
                    }),
                );
            });

            it('should revoke object URL on dialog cancel', () => {
                modalService.open.mockReturnValue(of(undefined));

                triggerFileSelect(spectator, createValidFile());

                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
            });

            it('should send nothing on dialog cancel', () => {
                modalService.open.mockReturnValue(of(undefined));

                triggerFileSelect(spectator, createValidFile());

                expect(pictureService.requestEdit).not.toHaveBeenCalled();
            });

            it('should send the file and the texts to a moderator', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(requested());
                const file = createValidFile();

                triggerFileSelect(spectator, file);

                expect(pictureService.requestEdit).toHaveBeenCalledWith(42, mockEdit, file);
                expect(pictureService.replaceFile).not.toHaveBeenCalled();
                expect(notification.info).toHaveBeenCalledWith('Изменение иллюстрации отправлено на модерацию');
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            it('should give the texts and the preview back with what was refused', () => {
                const errors = { ...noErrors, other: 'Файл повреждён' };
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(NEVER);
                pictureService.requestEdit.mockReturnValue(of({ status: 'refused', errors }));

                triggerFileSelect(spectator, createValidFile());

                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toMatchObject({ ...mockEdit, previewUrl: 'blob:preview-url', errors });
                expect(URL.revokeObjectURL).not.toHaveBeenCalled();
            });

            it('should show error notification on upload failure', () => {
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.requestEdit.mockReturnValue(throwError(() => new Error('Upload failed')));

                triggerFileSelect(spectator, createValidFile());

                expect(notification.error).toHaveBeenCalledWith('Не удалось заменить файл иллюстрации');
                expect(lastDialogData()).toMatchObject({ ...mockEdit, previewUrl: 'blob:preview-url' });
                expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
            });

            it('should not ask for a file while a change to the picture is on its way', () => {
                spectator.detectChanges();
                const click = jest.spyOn(
                    spectator.query<HTMLInputElement>('[data-testid="detail-file-input"]') as HTMLInputElement,
                    'click',
                );

                sendingPictures.set(new Set([42]));
                spectator.component.selectFile();
                expect(click).not.toHaveBeenCalled();

                sendingPictures.set(new Set());
                spectator.component.selectFile();
                expect(click).toHaveBeenCalledTimes(1);
            });

            it('should revoke object URL after upload completes', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(requested());

                triggerFileSelect(spectator, createValidFile());

                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
            });
        });

        describe('deletion', () => {
            let modalService: jest.Mocked<ModalService>;
            let notification: SpyObject<NotificationService>;
            let routerNavigateSpy: jest.SpyInstance;

            beforeEach(() => {
                modalService = spectator.inject(ModalService);
                notification = spectator.inject(NotificationService);
                routerNavigateSpy = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
            });

            it('should disable delete button when articles exist', () => {
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(false);
            });

            it('should enable delete button when nothing shows the picture', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(true);
            });

            it('should disable delete button when only news show the picture', () => {
                pictureService.getPictureUsage.mockReturnValue(of(newsOnlyUsage));
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(false);
            });

            it('should not ask while a change to the picture is on its way', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                sendingPictures.set(new Set([42]));

                spectator.component.deletePicture();

                expect(spectator.component.canDelete()).toBe(false);
                expect(modalService.open).not.toHaveBeenCalled();
            });

            it('should disable delete button when the usage is still loading', () => {
                pictureService.getPictureUsage.mockReturnValue(NEVER);
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(false);
            });

            it('should disable delete button when the usage fails to load', () => {
                pictureService.getPictureUsage.mockReturnValue(throwError(() => new Error('Network error')));
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(false);
            });

            it('should ask for a reason instead of a confirmation', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of(undefined));

                spectator.component.deletePicture();

                expect(modalService.open).toHaveBeenCalledWith(
                    expect.any(Function),
                    expect.objectContaining({ disableClose: true }),
                );
                expect(spectator.inject(ConfirmationService).open).not.toHaveBeenCalled();
            });

            it('should not call API when the dialog is cancelled', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of(undefined));

                spectator.component.deletePicture();

                expect(pictureService.requestDeletion).not.toHaveBeenCalled();
            });

            it('should show pending notification without redirect for regular user', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                pictureService.requestDeletion.mockReturnValue(requested());

                spectator.component.deletePicture();

                expect(pictureService.requestDeletion).toHaveBeenCalledWith(42, 'Повтор другой иллюстрации');
                expect(pictureService.deletePicture).not.toHaveBeenCalled();
                expect(notification.info).toHaveBeenCalledWith('Запрос на удаление иллюстрации отправлен на модерацию');
                expect(routerNavigateSpy).not.toHaveBeenCalled();
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            describe('when a page has come to show the picture', () => {
                beforeEach(() => {
                    pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                    modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                    pictureService.requestDeletion.mockReturnValue(of({ status: 'in-use', usage: newsOnlyUsage }));
                    spectator.detectChanges();

                    spectator.component.deletePicture();
                    spectator.detectChanges();
                });

                it('should say so and not ask again', () => {
                    expect(notification.error).toHaveBeenCalledTimes(1);
                    expect(notification.error).toHaveBeenCalledWith(
                        'Иллюстрация используется в статьях или новостях и не может быть удалена',
                    );
                    expect(modalService.open).toHaveBeenCalledTimes(1);
                });

                it('should name the page from the refusal and keep the deletion disabled', () => {
                    expect(spectator.query('[data-testid="detail-news-link"]')).toHaveExactTrimmedText(
                        'Открытие выставки',
                    );
                    expect(spectator.component.canDelete()).toBe(false);
                    expect(pictureService.getPictureUsage).toHaveBeenCalledTimes(1);
                });
            });

            it('should give the reason back with what was refused', () => {
                const errors = { ...noErrors, reason: 'Причина слишком длинная' };
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.requestDeletion.mockReturnValue(of({ status: 'refused', errors }));

                spectator.component.deletePicture();

                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toEqual({ reason: 'Повтор другой иллюстрации', errors });
                expect(notification.error).not.toHaveBeenCalled();
            });

            it.each([
                ['the picture is gone', 404],
                ['the reader is signed out', 401],
            ])('should not ask again when %s', (_reason, status) => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.requestDeletion.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

                spectator.component.deletePicture();

                expect(notification.error).toHaveBeenCalledWith('Не удалось удалить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should not repeat an earlier refusal when the next try fails', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор'))
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.requestDeletion
                    .mockReturnValueOnce(of({ status: 'refused', errors: { ...noErrors, reason: 'Мало' } }))
                    .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

                spectator.component.deletePicture();

                expect(modalService.open).toHaveBeenCalledTimes(3);
                expect(lastDialogData()).toEqual({ reason: 'Повтор другой иллюстрации', errors: noErrors });
            });

            it('should give the reason back when the request fails', () => {
                pictureService.getPictureUsage.mockReturnValue(of(unusedUsage));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.requestDeletion.mockReturnValue(throwError(() => new Error('Server error')));

                spectator.component.deletePicture();

                expect(notification.error).toHaveBeenCalledWith('Не удалось удалить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toEqual({ reason: 'Повтор другой иллюстрации', errors: noErrors });
            });
        });
    });

    describe('with a picture its uploader may still change', () => {
        let modalService: jest.Mocked<ModalService>;
        let notification: SpyObject<NotificationService>;
        let routeData: BehaviorSubject<{ readonly picture: Picture }>;

        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                slowRouterProvider,
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(of(unusedUsage)),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                    updatePicture: jest.fn(),
                    replaceFile: jest.fn(),
                    requestEdit: jest.fn(),
                    requestDeletion: jest.fn(),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockEditableUser) } },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            jest.clearAllMocks();
            routeData = new BehaviorSubject({ picture: editablePicture });
            spectator = createComponent({
                providers: [{ provide: ActivatedRoute, useValue: { data: routeData } }],
            });
            pictureService = spectator.inject(PictureService);
            modalService = spectator.inject(ModalService);
            notification = spectator.inject(NotificationService);
            spectator.detectChanges();
        });

        it('should save the texts at once, without a reason', () => {
            modalService.open.mockReturnValue(of(mockDirectEdit));
            pictureService.updatePicture.mockReturnValue(changed(editablePicture));

            spectator.click('[data-testid="detail-title"]');

            expect(lastDialogData()).toMatchObject({ asksReason: false, errors: noErrors });
            expect(pictureService.updatePicture).toHaveBeenCalledWith(42, mockDirectEdit);
            expect(pictureService.requestEdit).not.toHaveBeenCalled();
            expect(notification.success).toHaveBeenCalledWith('Иллюстрация изменена');
        });

        it('should not save texts nobody has changed', () => {
            const { title, source } = editablePicture;
            modalService.open.mockReturnValue(of({ title, source, reason: undefined }));

            spectator.click('[data-testid="detail-title"]');

            expect(pictureService.updatePicture).not.toHaveBeenCalled();
            expect(notification.success).not.toHaveBeenCalled();
        });

        it('should show the texts as the API saved them', () => {
            modalService.open.mockReturnValue(of(mockDirectEdit));
            pictureService.updatePicture.mockReturnValue(
                changed({ ...editablePicture, title: 'Новое «описание»', source: 'Архив музея' }),
            );

            spectator.click('[data-testid="detail-title"]');
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Новое «описание»');
            expect(spectator.query('[data-testid="detail-source"]')).toHaveExactTrimmedText('Архив музея');
        });

        it('should show a change the reader sent before leaving the page and coming back', () => {
            changedPictureSubject.next({ ...editablePicture, title: 'Новое описание' });
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Новое описание');
            expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
        });

        it('should show a request the reader sent before leaving the page and coming back', () => {
            pictureService.getPicturePending.mockReturnValue(of([createPending()]));

            requestedChangeSubject.next(43);
            spectator.detectChanges();
            expect(spectator.query('[data-testid="pending-banner"]')).not.toExist();

            requestedChangeSubject.next(42);
            spectator.detectChanges();
            expect(spectator.query('[data-testid="pending-banner"]')).toExist();
        });

        it('should reload the requests, which are compared with the picture, after a direct edit', () => {
            modalService.open.mockReturnValue(of(mockDirectEdit));
            pictureService.updatePicture.mockReturnValue(changed(editablePicture));

            spectator.click('[data-testid="detail-title"]');

            expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
        });

        it('should still ask a moderator for a new file', () => {
            mockObjectUrls();
            modalService.open.mockReturnValue(of(mockEdit));
            pictureService.requestEdit.mockReturnValue(requested());
            const file = createValidFile();

            triggerFileSelect(spectator, file);

            expect(lastDialogData()).toMatchObject({ asksReason: true });
            expect(pictureService.requestEdit).toHaveBeenCalledWith(42, mockEdit, file);
            expect(pictureService.replaceFile).not.toHaveBeenCalled();
        });

        describe('when the time to do it is over', () => {
            const notice =
                'Теперь изменить иллюстрацию можно только через модератора. Сохраните ещё раз, чтобы отправить изменение на модерацию.';

            function saveTooLate(secondAnswer?: PictureEdit): void {
                modalService.open
                    .mockReturnValueOnce(of(mockDirectEdit))
                    .mockReturnValueOnce(of(secondAnswer))
                    .mockReturnValue(of(undefined));
                pictureService.updatePicture.mockReturnValue(of({ status: 'not-editable' }));
                pictureService.requestEdit.mockReturnValue(requested());

                spectator.click('[data-testid="detail-title"]');
            }

            it('should give the typed texts back with a notice and send nothing by itself', () => {
                saveTooLate();

                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(lastDialogData()).toMatchObject({
                    ...mockDirectEdit,
                    asksReason: true,
                    errors: { ...noErrors, other: notice },
                });
                expect(pictureService.requestEdit).not.toHaveBeenCalled();
                expect(notification.error).not.toHaveBeenCalled();
            });

            it('should ask a moderator when the reader saves again', () => {
                saveTooLate(mockEdit);

                expect(pictureService.requestEdit).toHaveBeenCalledWith(42, mockEdit);
                expect(pictureService.updatePicture).toHaveBeenCalledTimes(1);
                expect(notification.info).toHaveBeenCalledWith('Изменение иллюстрации отправлено на модерацию');
            });

            it('should ask a moderator at once from then on', () => {
                saveTooLate();
                modalService.open.mockReturnValue(of(mockEdit));

                spectator.click('[data-testid="detail-title"]');

                expect(lastDialogData()).toMatchObject({ asksReason: true, errors: noErrors });
                expect(pictureService.requestEdit).toHaveBeenCalledWith(42, mockEdit);
                expect(pictureService.updatePicture).toHaveBeenCalledTimes(1);
            });
        });

        describe.each<readonly [string, () => void]>([
            ['has left the page', () => spectator.fixture.destroy()],
            ['is on the way to another page', () => void spectator.inject(Router).navigateByUrl('/slow')],
        ])('when the reader %s before the answer', (_where, leave) => {
            /** Sends new texts, leaves, and gets the answer. */
            function answerAfterLeaving(answer: Observable<PictureEditOutcome>): void {
                const arrived = new Subject<void>();
                modalService.open.mockReturnValueOnce(of(mockDirectEdit)).mockReturnValue(of(undefined));
                pictureService.updatePicture.mockReturnValue(arrived.pipe(switchMap(() => answer)));
                spectator.click('[data-testid="detail-title"]');
                leave();
                arrived.next();
            }

            it('should still say that the change was made', () => {
                answerAfterLeaving(changed(editablePicture));

                expect(notification.success).toHaveBeenCalledWith('Иллюстрация изменена');
            });

            it.each<readonly [string, Observable<PictureEditOutcome>, string]>([
                [
                    'was refused',
                    of({ status: 'refused', errors: { ...noErrors, source: 'Укажите источник' } }),
                    'Не удалось изменить иллюстрацию: Укажите источник',
                ],
                [
                    'was refused for a reason no field answers for',
                    of({ status: 'refused', errors: { ...noErrors, other: 'Файл слишком большой' } }),
                    'Не удалось изменить иллюстрацию: Файл слишком большой',
                ],
                [
                    'came too late',
                    of({ status: 'not-editable' }),
                    'Не удалось изменить иллюстрацию: теперь это можно сделать только через модератора',
                ],
                ['failed', throwError(() => new HttpErrorResponse({ status: 500 })), 'Не удалось изменить иллюстрацию'],
            ])('should say that it %s, and open no dialog', (_outcome, answer, message) => {
                answerAfterLeaving(answer);

                expect(notification.error).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledWith(message);
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it.each<readonly [string, Observable<PictureDeletionOutcome>, string]>([
                [
                    'was refused',
                    of({ status: 'refused', errors: { ...noErrors, reason: 'Укажите причину' } }),
                    'Не удалось удалить иллюстрацию: Укажите причину',
                ],
                ['failed', throwError(() => new HttpErrorResponse({ status: 500 })), 'Не удалось удалить иллюстрацию'],
            ])(
                'should say that a request to delete %s, and not ask for the reason again',
                (_outcome, answer, message) => {
                    const arrived = new Subject<void>();
                    modalService.open.mockReturnValueOnce(of('Повтор')).mockReturnValue(of(undefined));
                    pictureService.requestDeletion.mockReturnValue(arrived.pipe(switchMap(() => answer)));
                    spectator.component.deletePicture();

                    leave();
                    arrived.next();

                    expect(notification.error).toHaveBeenCalledTimes(1);
                    expect(notification.error).toHaveBeenCalledWith(message);
                    expect(modalService.open).toHaveBeenCalledTimes(1);
                },
            );

            it('should see a new file through and let go of its preview', () => {
                mockObjectUrls();
                const answer = new Subject<PictureEditOutcome>();
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.requestEdit.mockReturnValue(answer);
                triggerFileSelect(spectator, createValidFile());

                leave();
                answer.next({ status: 'requested' });
                answer.complete();

                expect(notification.info).toHaveBeenCalledWith('Изменение иллюстрации отправлено на модерацию');
                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
            });
        });

        describe('when another picture opens before the answer', () => {
            const anotherPicture: Picture = { ...editablePicture, id: 43, title: 'Вид на Неву' };

            function openAnotherPicture(): void {
                routeData.next({ picture: anotherPicture });
                spectator.detectChanges();
            }

            it.each<readonly [string, Observable<PictureEditOutcome>]>([
                ['was made', changed({ ...editablePicture, title: 'Новое описание' })],
                ['is no longer allowed', of({ status: 'not-editable' })],
            ])('should leave its texts and rights alone when the change %s', (_outcome, answer) => {
                const opened = new Subject<void>();
                modalService.open.mockReturnValueOnce(of(mockDirectEdit)).mockReturnValueOnce(of(undefined));
                pictureService.updatePicture.mockReturnValue(opened.pipe(switchMap(() => answer)));
                spectator.click('[data-testid="detail-title"]');

                openAnotherPicture();
                opened.next();
                spectator.detectChanges();

                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Вид на Неву');
                expect(spectator.component.picture()).toEqual(anotherPicture);
            });

            it.each<readonly [string, Observable<PictureEditOutcome>, string]>([
                [
                    'is no longer editable',
                    of({ status: 'not-editable' }),
                    'Не удалось изменить иллюстрацию: теперь это можно сделать только через модератора',
                ],
                [
                    'is refused',
                    of({ status: 'refused', errors: { ...noErrors, title: 'Мало' } }),
                    'Не удалось изменить иллюстрацию: Мало',
                ],
                ['fails', throwError(() => new HttpErrorResponse({ status: 500 })), 'Не удалось изменить иллюстрацию'],
            ])('should not open the dialog of the first one over it when that one %s', (_outcome, answer, message) => {
                const opened = new Subject<void>();
                modalService.open.mockReturnValueOnce(of(mockDirectEdit)).mockReturnValueOnce(of(undefined));
                pictureService.updatePicture.mockReturnValue(opened.pipe(switchMap(() => answer)));
                spectator.click('[data-testid="detail-title"]');

                openAnotherPicture();
                opened.next();

                expect(modalService.open).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledWith(message);
            });

            it.each<readonly [string, Observable<PictureDeletionOutcome>, string]>([
                [
                    'is refused',
                    of({ status: 'refused', errors: { ...noErrors, reason: 'Мало' } }),
                    'Не удалось удалить иллюстрацию: Мало',
                ],
                ['fails', throwError(() => new HttpErrorResponse({ status: 500 })), 'Не удалось удалить иллюстрацию'],
            ])('should not ask over it for a reason again when the deletion %s', (_outcome, answer, message) => {
                const opened = new Subject<void>();
                modalService.open.mockReturnValueOnce(of('Повтор')).mockReturnValueOnce(of(undefined));
                pictureService.requestDeletion.mockReturnValue(opened.pipe(switchMap(() => answer)));
                spectator.component.deletePicture();

                openAnotherPicture();
                opened.next();

                expect(modalService.open).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledWith(message);
            });

            it('should show its own requests only, whenever the answer about the first one comes', () => {
                const answer = new Subject<PictureEditOutcome>();
                const ownRequests = new Subject<readonly PicturePending[]>();
                pictureService.getPicturePending
                    .mockReturnValueOnce(of([createPending(), createPending({ id: 2 })]))
                    .mockReturnValueOnce(ownRequests)
                    .mockReturnValue(throwError(() => new Error('Pending failed')));
                openAnotherPicture();
                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(2);
                modalService.open.mockReturnValue(of(mockDirectEdit));
                pictureService.updatePicture.mockReturnValue(answer);
                spectator.click('[data-testid="detail-title"]');

                routeData.next({ picture: { ...anotherPicture, id: 44 } });
                spectator.detectChanges();
                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(0);

                changedPictureSubject.next(anotherPicture);
                answer.next({ status: 'changed' });
                ownRequests.next([createPending({ id: 3 })]);
                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);
            });

            it('should not keep the requests of the first one when its own fail to load', () => {
                pictureService.getPicturePending
                    .mockReturnValueOnce(of([createPending()]))
                    .mockReturnValueOnce(throwError(() => new Error('Pending failed')));
                openAnotherPicture();
                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);

                routeData.next({ picture: { ...anotherPicture, id: 44 } });
                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(0);
            });

            it('should leave its usage alone when the first one is in use', () => {
                const answer = new Subject<PictureDeletionOutcome>();
                modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                pictureService.requestDeletion.mockReturnValue(answer);
                spectator.component.deletePicture();

                openAnotherPicture();
                answer.next({ status: 'in-use', usage: newsOnlyUsage });
                answer.complete();
                spectator.detectChanges();

                expect(notification.error).toHaveBeenCalledTimes(1);
                expect(spectator.query('[data-testid="detail-news-link"]')).toBeNull();
                expect(spectator.component.canDelete()).toBe(true);
            });
        });
    });

    describe('without edit permission', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(of(mockUsage)),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockReadonlyUser) } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: mockPicture }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            spectator = createComponent();
        });

        it('should not show editable class on title', () => {
            spectator.detectChanges();
            const title = spectator.query('[data-testid="detail-title"]');
            expect(title).toBeTruthy();
            expect(title?.classList).not.toContain('detail__value--editable');
        });

        it('should not open the dialog on title click', () => {
            spectator.detectChanges();
            spectator.click('[data-testid="detail-title"]');
            expect(spectator.inject(ModalService).open).not.toHaveBeenCalled();
        });
    });

    describe('without clipboard support', () => {
        const windowWithoutClipboard = { navigator: {} } as unknown as Window;

        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(of(mockUsage)),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockEditableUser) } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: mockPicture }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: windowWithoutClipboard },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            spectator = createComponent();
        });

        it('should report a failure instead of throwing when the clipboard API is missing', () => {
            spectator.detectChanges();
            const notifications = spectator.inject(NotificationService);

            expect(() => {
                spectator.component.copyInsertCode();
            }).not.toThrow();
            expect(notifications.error).toHaveBeenCalledWith('Не удалось скопировать код @42@');
        });
    });

    describe('with not-found result', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(EMPTY),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockEditableUser) } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: 'not-found' }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            spectator = createComponent();
        });

        it('should show not-found error', () => {
            spectator.detectChanges();
            const error = spectator.query('[data-testid="detail-error"]');
            expect(error).toBeTruthy();
            expect(error?.textContent).toContain('Иллюстрация не найдена');
        });
    });

    describe('with moderator user', () => {
        let routeData: BehaviorSubject<{ readonly picture: Picture }>;

        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                slowRouterProvider,
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(of(mockUsage)),
                    getPicturePending: jest.fn().mockReturnValue(of([createPending({ requester: anotherRequester })])),
                    approvePending: jest.fn().mockReturnValue(of({ status: 'done' })),
                    withdrawPending: jest.fn().mockReturnValue(of({ status: 'done' })),
                    updatePicture: jest.fn(),
                    replaceFile: jest.fn(),
                    requestEdit: jest.fn(),
                    deletePicture: jest.fn(),
                    requestDeletion: jest.fn(),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                {
                    provide: AuthService,
                    useValue: { user$: of(moderatorUser) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            jest.clearAllMocks();
            routeData = new BehaviorSubject({ picture: editablePicture });
            spectator = createComponent({
                providers: [{ provide: ActivatedRoute, useValue: { data: routeData } }],
            });
            pictureService = spectator.inject(PictureService);
        });

        describe('text editing', () => {
            let modalService: jest.Mocked<ModalService>;

            beforeEach(() => {
                modalService = spectator.inject(ModalService);
                spectator.detectChanges();
            });

            it('should save the texts of any picture at once, without a reason', () => {
                modalService.open.mockReturnValue(of(mockDirectEdit));
                pictureService.updatePicture.mockReturnValue(changed(mockPicture));

                spectator.click('[data-testid="detail-title"]');

                expect(lastDialogData()).toMatchObject({ asksReason: false });
                expect(pictureService.updatePicture).toHaveBeenCalledWith(42, mockDirectEdit);
                expect(pictureService.requestEdit).not.toHaveBeenCalled();
            });

            it('should save them at once also when the API took the moderator for a guest', () => {
                routeData.next({ picture: mockPicture });
                spectator.detectChanges();
                modalService.open.mockReturnValue(of(mockDirectEdit));
                pictureService.updatePicture.mockReturnValue(changed(editablePicture));

                spectator.click('[data-testid="detail-title"]');

                expect(lastDialogData()).toMatchObject({ asksReason: false });
                expect(pictureService.updatePicture).toHaveBeenCalledWith(42, mockDirectEdit);
                expect(pictureService.requestEdit).not.toHaveBeenCalled();
            });

            it('should send a request instead after losing the rank', () => {
                modalService.open.mockReturnValueOnce(of(mockDirectEdit)).mockReturnValueOnce(of(mockEdit));
                pictureService.updatePicture.mockReturnValue(of({ status: 'not-editable' }));
                pictureService.requestEdit.mockReturnValue(requested());

                spectator.click('[data-testid="detail-title"]');

                expect(lastDialogData()).toMatchObject({ asksReason: true });
                expect(pictureService.updatePicture).toHaveBeenCalledTimes(1);
                expect(pictureService.requestEdit).toHaveBeenCalledWith(42, mockEdit);
            });
        });

        describe('file replacement', () => {
            const replacedPicture: Picture = {
                ...mockPicture,
                title: 'Новое описание',
                imageUrl: '/images/0000/0042.jpg?v=12345',
            };

            beforeEach(() => {
                mockObjectUrls();
                spectator.inject(ModalService).open.mockReturnValue(of(mockDirectEdit));
                pictureService.replaceFile.mockReturnValue(changed(replacedPicture));
            });

            it('should replace the file at once, without a reason', () => {
                const file = createValidFile();

                triggerFileSelect(spectator, file);

                expect(lastDialogData()).toMatchObject({ asksReason: false });
                expect(pictureService.replaceFile).toHaveBeenCalledWith(42, file, mockDirectEdit);
                expect(pictureService.requestEdit).not.toHaveBeenCalled();
            });

            it('should update image and title', () => {
                triggerFileSelect(spectator, createValidFile());
                spectator.detectChanges();

                expect(spectator.inject(NotificationService).success).toHaveBeenCalledWith('Файл иллюстрации заменён');
                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Новое описание');
                expect(spectator.query('[data-testid="detail-image"] img')).toHaveAttribute(
                    'src',
                    '/images/0000/0042.jpg?v=12345',
                );
            });

            it('should open lightbox with overridden image after replacement', () => {
                triggerFileSelect(spectator, createValidFile());
                spectator.detectChanges();

                spectator.component.onImageClick();

                expect(spectator.inject(PictureLightboxService).openWithPicture).toHaveBeenCalledWith(
                    expect.objectContaining({
                        imageUrl: '/images/0000/0042.jpg?v=12345',
                        title: 'Новое описание',
                    }),
                );
            });
        });

        describe('deletion', () => {
            let confirmationService: SpyObject<ConfirmationService>;

            beforeEach(() => {
                pictureService.getPictureUsage.mockReturnValueOnce(of(unusedUsage));
                confirmationService = spectator.inject(ConfirmationService);
                spectator.detectChanges();
            });

            it('should ask for a confirmation, not for a reason', () => {
                confirmationService.open.mockReturnValue(of('cancel'));

                spectator.component.deletePicture();

                expect(confirmationService.open).toHaveBeenCalledWith(
                    expect.objectContaining({
                        title: 'Удаление иллюстрации',
                        message: 'Вы уверены, что хотите удалить эту иллюстрацию?',
                        disableClose: true,
                    }),
                );
                expect(spectator.inject(ModalService).open).not.toHaveBeenCalled();
                expect(pictureService.deletePicture).not.toHaveBeenCalled();
            });

            it('should not ask again when the deletion fails', () => {
                confirmationService.open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(throwError(() => new Error('Server error')));

                spectator.component.deletePicture();

                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                    'Не удалось удалить иллюстрацию',
                );
                expect(confirmationService.open).toHaveBeenCalledTimes(1);
            });

            it('should say why the deletion was refused', () => {
                const errors = { ...noErrors, other: 'Ваш аккаунт ограничен' };
                confirmationService.open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(of({ status: 'refused', errors }));

                spectator.component.deletePicture();

                expect(spectator.inject(NotificationService).error).toHaveBeenCalledTimes(1);
                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith('Ваш аккаунт ограничен');
                expect(confirmationService.open).toHaveBeenCalledTimes(1);
                expect(spectator.inject(ModalService).open).not.toHaveBeenCalled();
            });

            it('should not stay silent about a refusal the contract does not foresee', () => {
                confirmationService.open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(
                    of({ status: 'refused', errors: { ...noErrors, reason: 'Укажите причину' } }),
                );

                spectator.component.deletePicture();

                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                    'Не удалось удалить иллюстрацию',
                );
            });

            it('should redirect and show success', () => {
                confirmationService.open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(of({ status: 'deleted' }));
                const navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);

                spectator.component.deletePicture();

                expect(pictureService.deletePicture).toHaveBeenCalledWith(42);
                expect(pictureService.requestDeletion).not.toHaveBeenCalled();
                expect(spectator.inject(NotificationService).success).toHaveBeenCalledWith('Иллюстрация удалена');
                expect(navigate).toHaveBeenCalledWith(['/pictures']);
            });
        });

        describe('when another picture opens before the answer', () => {
            let navigate: jest.SpyInstance;
            let notification: SpyObject<NotificationService>;

            beforeEach(() => {
                pictureService.getPictureUsage.mockReturnValueOnce(of(unusedUsage));
                navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
                notification = spectator.inject(NotificationService);
                spectator.detectChanges();
            });

            function openAnotherPicture(): void {
                routeData.next({ picture: { ...mockPicture, id: 43, title: 'Вид на Неву' } });
                spectator.detectChanges();
            }

            it('should say that the first one is deleted and stay', () => {
                const answer = new Subject<PictureDeletionOutcome>();
                spectator.inject(ConfirmationService).open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(answer);
                spectator.component.deletePicture();

                openAnotherPicture();
                answer.next({ status: 'deleted' });

                expect(notification.success).toHaveBeenCalledWith('Иллюстрация удалена');
                expect(navigate).not.toHaveBeenCalled();
            });

            it('should say that the request is approved and stay', () => {
                const answer = new Subject<PictureDecisionOutcome>();
                pictureService.approvePending.mockReturnValueOnce(answer);
                spectator.click('[data-testid="pending-banner-approve"]');

                openAnotherPicture();
                answer.next({ status: 'done' });

                expect(notification.success).toHaveBeenCalledWith('Изменение иллюстрации одобрено');
                expect(navigate).not.toHaveBeenCalled();
            });

            it('should say that the request is already settled and stay', () => {
                const answer = new Subject<PictureDecisionOutcome>();
                pictureService.approvePending.mockReturnValueOnce(answer);
                spectator.click('[data-testid="pending-banner-approve"]');

                openAnotherPicture();
                answer.error(new HttpErrorResponse({ status: 404 }));

                expect(notification.info).toHaveBeenCalledTimes(1);
                expect(navigate).not.toHaveBeenCalled();
            });
        });

        describe.each<readonly [string, () => void]>([
            ['has left the page', () => spectator.fixture.destroy()],
            ['is on the way to another page', () => void spectator.inject(Router).navigateByUrl('/slow')],
        ])('when the moderator %s before the answer', (_where, leave) => {
            let navigate: jest.SpyInstance;
            let notification: SpyObject<NotificationService>;

            beforeEach(() => {
                pictureService.getPictureUsage.mockReturnValueOnce(of(unusedUsage));
                navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
                notification = spectator.inject(NotificationService);
                spectator.detectChanges();
            });

            it('should say that the picture is deleted and not call them back', () => {
                const answer = new Subject<PictureDeletionOutcome>();
                spectator.inject(ConfirmationService).open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(answer);
                spectator.component.deletePicture();

                leave();
                answer.next({ status: 'deleted' });

                expect(notification.success).toHaveBeenCalledWith('Иллюстрация удалена');
                expect(navigate).not.toHaveBeenCalled();
            });

            it.each<readonly [string, Observable<PictureDecisionOutcome>, 'success' | 'info' | 'error', string]>([
                ['is made', of({ status: 'done' }), 'success', 'Изменение иллюстрации отклонено'],
                [
                    'comes too late',
                    throwError(() => new HttpErrorResponse({ status: 404 })),
                    'info',
                    'Решение по этому изменению иллюстрации уже принято, либо пользователь его отменил',
                ],
                [
                    'fails',
                    throwError(() => new HttpErrorResponse({ status: 500 })),
                    'error',
                    'Не удалось отклонить изменение иллюстрации',
                ],
            ])('should say that a decision %s and not call them back', (_outcome, answer, type, message) => {
                const arrived = new Subject<void>();
                pictureService.withdrawPending.mockReturnValueOnce(arrived.pipe(switchMap(() => answer)));
                spectator.click('[data-testid="pending-banner-reject"]');

                leave();
                arrived.next();

                expect(notification[type]).toHaveBeenCalledWith(message);
                expect(navigate).not.toHaveBeenCalled();
            });
        });

        it('should show approve and reject buttons for foreign pending', () => {
            spectator.detectChanges();

            expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeTruthy();
            expect(spectator.query('[data-testid="pending-banner-reject"]')).toBeTruthy();
            expect(spectator.query('[data-testid="pending-banner-author"]')).toBeTruthy();
        });

        it('should not take a decision while a change to the picture is on its way', () => {
            jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
            sendingPictures.set(new Set([42]));
            spectator.detectChanges();

            expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeDisabled();
            expect(spectator.query('[data-testid="pending-banner-reject"]')).toBeDisabled();

            sendingPictures.set(new Set([43]));
            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');

            expect(pictureService.approvePending).toHaveBeenCalledTimes(1);
        });

        it('should approve pending and open pictures history', () => {
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);
            jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');

            expect(pictureService.approvePending).toHaveBeenCalledWith(1);
            expect(notification.success).toHaveBeenCalledWith('Изменение иллюстрации одобрено');
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        describe('when the moderator corrects the texts of a request', () => {
            const correction = { title: 'Описание без ошибки', source: 'Архив музея, ф. 7' };
            const pending = createPending({ requester: anotherRequester, source: 'Архив музея' });

            let modalService: jest.Mocked<ModalService>;
            let notification: SpyObject<NotificationService>;
            let navigate: jest.SpyInstance;

            beforeEach(() => {
                modalService = spectator.inject(ModalService);
                notification = spectator.inject(NotificationService);
                navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
                pictureService.getPicturePending.mockReturnValueOnce(of([pending]));
                spectator.detectChanges();
            });

            function approveCorrected(): void {
                spectator.typeInElement(correction.title, '[data-testid="pending-banner-new-title"]');
                spectator.typeInElement(correction.source, '[data-testid="pending-banner-new-source"]');
                spectator.click('[data-testid="pending-banner-approve"]');
            }

            it('should approve the request first, then save the corrected texts over it', () => {
                const approval = new Subject<PictureDecisionOutcome>();
                pictureService.approvePending.mockReturnValueOnce(approval);
                pictureService.updatePicture.mockReturnValue(changed({ ...editablePicture, ...correction }));

                approveCorrected();
                expect(pictureService.updatePicture).not.toHaveBeenCalled();
                approval.next({ status: 'done' });
                approval.complete();

                expect(pictureService.updatePicture).toHaveBeenCalledWith(42, { ...correction, reason: undefined });
                expect(notification.success.mock.calls).toEqual([['Изменение иллюстрации одобрено с вашими правками']]);
                expect(mockLogger().info).toHaveBeenCalledWith('Picture changed', {
                    id: 42,
                    action: 'Правки к одобренному изменению',
                });
                expect(navigate).toHaveBeenCalledWith(['/history/pictures']);
            });

            it('should hold the request until the corrected texts are saved', () => {
                const saving = new Subject<PictureEditOutcome>();
                pictureService.updatePicture.mockReturnValue(saving);

                approveCorrected();

                expect(spectator.component.pendingActionInProgress()).toBe(pending.id);
                expect(navigate).not.toHaveBeenCalled();

                saving.next({ status: 'changed' });
                saving.complete();

                expect(spectator.component.pendingActionInProgress()).toBeUndefined();
                expect(navigate).toHaveBeenCalledTimes(1);
            });

            it('should save nothing when the approval fails, and keep what is typed', () => {
                pictureService.approvePending.mockReturnValueOnce(
                    throwError(() => new HttpErrorResponse({ status: 500 })),
                );

                approveCorrected();
                spectator.detectChanges();

                expect(pictureService.updatePicture).not.toHaveBeenCalled();
                expect(notification.error).toHaveBeenCalledWith('Не удалось одобрить изменение иллюстрации');
                expect(spectator.query('[data-testid="pending-banner-new-title"]')).toHaveValue(correction.title);
            });

            it('should give the corrected texts back in the dialog when saving them fails', () => {
                pictureService.updatePicture
                    .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
                    .mockReturnValueOnce(changed({ ...editablePicture, ...correction }));
                modalService.open.mockReturnValue(of({ ...correction, reason: undefined }));

                approveCorrected();

                expect(notification.error).toHaveBeenCalledWith(
                    'Изменение иллюстрации одобрено, но ваши правки не сохранены',
                );
                expect(lastDialogData()).toMatchObject({ ...correction, asksReason: false });
                expect(pictureService.approvePending).toHaveBeenCalledTimes(1);
                expect(pictureService.updatePicture).toHaveBeenCalledTimes(2);
                expect(navigate).toHaveBeenCalledTimes(1);
            });

            it('should say what of the corrected texts was refused, and leave when the moderator gives up', () => {
                const errors = { ...noErrors, title: 'Подпись слишком короткая' };
                pictureService.updatePicture.mockReturnValue(of({ status: 'refused', errors }));
                modalService.open.mockReturnValue(of(undefined));

                approveCorrected();

                expect(lastDialogData()).toMatchObject({
                    heading: 'Правки к одобренному изменению',
                    ...correction,
                    errors,
                });
                expect(notification.success).not.toHaveBeenCalled();
                expect(navigate).toHaveBeenCalledWith(['/history/pictures']);
            });

            it('should compare a second try with the texts the approval has left', () => {
                pictureService.updatePicture.mockReturnValue(
                    of({ status: 'refused', errors: { ...noErrors, other: 'Отказано' } }),
                );
                modalService.open.mockReturnValue(
                    of({ title: pending.title, source: pending.source, reason: undefined }),
                );

                approveCorrected();

                expect(pictureService.updatePicture).toHaveBeenCalledTimes(1);
            });

            it('should see the corrected texts through after the moderator has left', () => {
                const approval = new Subject<PictureDecisionOutcome>();
                pictureService.approvePending.mockReturnValueOnce(approval);
                pictureService.updatePicture.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
                approveCorrected();

                spectator.fixture.destroy();
                approval.next({ status: 'done' });
                approval.complete();

                expect(pictureService.updatePicture).toHaveBeenCalledTimes(1);
                expect(notification.error).toHaveBeenCalledWith(
                    'Изменение иллюстрации одобрено, но ваши правки не сохранены',
                );
                expect(modalService.open).not.toHaveBeenCalled();
                expect(navigate).not.toHaveBeenCalled();
            });
        });

        it('should reject pending and open pictures history', () => {
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);
            jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(pictureService.withdrawPending).toHaveBeenCalledWith(1);
            expect(notification.success).toHaveBeenCalledWith('Изменение иллюстрации отклонено');
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        it('should open pictures history on approve delete pending', () => {
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.component.runPendingAction(
                createPending({ requester: anotherRequester, type: 'delete' }),
                'approve',
            );

            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
        });

        describe('when the picture has more than one pending', () => {
            const resolved = createPending({ id: 1, requester: anotherRequester });

            function setUpRouter(): Router {
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigate').mockResolvedValue(true);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
                return router;
            }

            const another = createPending({ id: 2, requester: { id: 8, name: 'Третий пользователь' } });

            it('should open pictures history after approve, since approval clears every pending', () => {
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'approve');

                expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
            });

            it('should stay and load the requests again after reject while another foreign pending remains', () => {
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'reject');

                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
                expect(router.navigate).not.toHaveBeenCalled();
            });

            it('should stay and load the requests again after reject while the pending of a namesake remains', () => {
                pictureService.getPicturePending.mockReturnValueOnce(
                    of([resolved, createPending({ id: 2, requester: { id: 8, name: moderatorUser.name } })]),
                );
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'reject');

                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
                expect(router.navigate).not.toHaveBeenCalled();
            });

            it('should keep what is typed in the other request when one is rejected', () => {
                pictureService.getPicturePending
                    .mockReturnValueOnce(of([another, resolved]))
                    .mockReturnValueOnce(of([another]));
                setUpRouter();
                spectator.detectChanges();

                spectator.typeInElement('Описание без ошибки', '[data-testid="pending-banner-new-title"]');
                spectator.component.runPendingAction(resolved, 'reject');
                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);
                expect(spectator.query('[data-testid="pending-banner-new-title"]')).toHaveValue('Описание без ошибки');
            });

            it.each<readonly [string, Observable<readonly PicturePending[]>]>([
                ['is on its way', NEVER],
                ['fails', throwError(() => new Error('Pending failed'))],
            ])('should take the rejected request off the page even while the new list %s', (_state, reload) => {
                pictureService.getPicturePending
                    .mockReturnValueOnce(of([resolved, another]))
                    .mockReturnValueOnce(reload);
                setUpRouter();
                spectator.detectChanges();

                spectator.component.runPendingAction(resolved, 'reject');
                spectator.detectChanges();

                expect(spectator.component.pendingChanges()).toEqual([another]);
                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(1);
            });

            it('should take no other decision while one is on its way', () => {
                const approval = new Subject<PictureDecisionOutcome>();
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                pictureService.approvePending.mockReturnValueOnce(approval);
                setUpRouter();
                spectator.detectChanges();

                spectator.component.runPendingAction(resolved, 'approve');
                spectator.detectChanges();
                spectator.component.runPendingAction(another, 'reject');

                spectator
                    .queryAll('[data-testid="pending-banner-reject"]')
                    .forEach(button => expect(button).toBeDisabled());
                expect(pictureService.withdrawPending).not.toHaveBeenCalled();
            });

            it('should open pictures history after reject 404 even with another foreign pending loaded', () => {
                pictureService.withdrawPending.mockReturnValueOnce(
                    throwError(() => new HttpErrorResponse({ status: 404 })),
                );
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'reject');

                expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
            });

            it('should open pictures history after reject when only the moderator own pending remains', () => {
                pictureService.getPicturePending.mockReturnValueOnce(
                    of([
                        resolved,
                        createPending({ id: 2, requester: { id: moderatorUser.id, name: moderatorUser.name } }),
                    ]),
                );
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'reject');

                expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
            });
        });

        it('should show info notification on approve 404 and open pictures history', () => {
            pictureService.approvePending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');

            expect(notification.info).toHaveBeenCalledWith(
                'Решение по этому изменению иллюстрации уже принято, либо пользователь его отменил',
            );
            expect(notification.error).not.toHaveBeenCalled();
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
        });

        it('should show info notification on reject 404 and open pictures history', () => {
            pictureService.withdrawPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(notification.info).toHaveBeenCalledWith(
                'Решение по этому изменению иллюстрации уже принято, либо пользователь его отменил',
            );
            expect(notification.error).not.toHaveBeenCalled();
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
        });

        it('should show error notification on approve generic error and stay on page', () => {
            pictureService.approvePending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');

            expect(notification.error).toHaveBeenCalledWith('Не удалось одобрить изменение иллюстрации');
            expect(notification.info).not.toHaveBeenCalled();
            expect(spectator.component.pendingActionInProgress()).toBeUndefined();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('should name the pages that keep the picture from being deleted when an approval is refused', () => {
            pictureService.approvePending.mockReturnValue(of({ status: 'in-use', usage: newsOnlyUsage }));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);
            pictureService.getPictureUsage.mockReturnValueOnce(of(unusedUsage));

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');
            spectator.detectChanges();

            expect(notification.error).toHaveBeenCalledTimes(1);
            expect(notification.error).toHaveBeenCalledWith(
                'Иллюстрация используется в статьях или новостях и не может быть удалена',
            );
            expect(spectator.query('[data-testid="detail-news-link"]')).toExist();
            expect(pictureService.getPictureUsage).toHaveBeenCalledTimes(1);
            expect(spectator.query('[data-testid="pending-banner"]')).toExist();
            expect(spectator.component.pendingActionInProgress()).toBeUndefined();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it.each([
            ['fails', (load: Subject<PictureUsage>) => load.error(new Error('Network error'))],
            ['finds no page', (load: Subject<PictureUsage>) => load.next(unusedUsage)],
        ])('should keep the pages a refused approval names when the load still on its way %s', (_outcome, finish) => {
            const load = new Subject<PictureUsage>();
            jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
            pictureService.getPictureUsage.mockReturnValueOnce(load);
            pictureService.approvePending.mockReturnValue(of({ status: 'in-use', usage: newsOnlyUsage }));
            spectator.detectChanges();

            spectator.click('[data-testid="pending-banner-approve"]');
            finish(load);
            spectator.detectChanges();

            expect(spectator.query('[data-testid="detail-news-link"]')).toExist();
            expect(spectator.component.canDelete()).toBe(false);
        });

        it('should show error notification on reject generic error and stay on page', () => {
            pictureService.withdrawPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(notification.error).toHaveBeenCalledWith('Не удалось отклонить изменение иллюстрации');
            expect(notification.info).not.toHaveBeenCalled();
            expect(router.navigate).not.toHaveBeenCalled();
        });
    });

    describe('with a picture nobody has given a source', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(EMPTY),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockEditableUser) } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: { ...mockPicture, source: undefined } }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
        });

        it('should not show an empty source', () => {
            spectator = createComponent();

            expect(spectator.query('[data-testid="detail-title"]')).toExist();
            expect(spectator.query('[data-testid="detail-source"]')).toBeNull();
        });
    });

    describe('with load-error result', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    changed$: changedPictureSubject,
                    requested$: requestedChangeSubject,
                    sendingPictures,
                    getPictureUsage: jest.fn().mockReturnValue(EMPTY),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                { provide: AuthService, useValue: { user$: of(mockEditableUser) } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: of({ picture: 'load-error' }) },
                },
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: WINDOW, useValue: mockWindow },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            spectator = createComponent();
        });

        it('should show load error', () => {
            spectator.detectChanges();
            const error = spectator.query('[data-testid="detail-load-error"]');
            expect(error).toBeTruthy();
            expect(error?.textContent).toContain('Ошибка загрузки');
        });
    });
});
