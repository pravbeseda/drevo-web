import { AuthService } from '../../../../services/auth/auth.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { PictureEditResult, PictureService } from '../../../../services/pictures/picture.service';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PictureDetailComponent } from './picture-detail.component';
import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { NotificationService, WINDOW } from '@drevo-web/core';
import { Picture, PictureArticle, PictureEdit, PicturePending } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { ModalService } from '@drevo-web/ui/modal';
import { createComponentFactory, mockProvider, Spectator, SpyObject } from '@ngneat/spectator/jest';
import { EMPTY, NEVER, of, throwError } from 'rxjs';

const mockPicture: Picture = {
    id: 42,
    folder: '0000',
    title: 'Вид на Кремль',
    source: 'Открытка 1912 года',
    user: 'Иванов И.И.',
    date: new Date('2025-03-15'),
    width: 1920,
    height: 1280,
    imageUrl: '/images/0000/0042.jpg',
    thumbnailUrl: '/images/thumbs/0000/0042.jpg',
};

const mockArticles: readonly PictureArticle[] = [
    { id: 10, title: 'Москва' },
    { id: 20, title: 'Достопримечательности' },
];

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
        pictureId: 42,
        pendingType: 'edit_title',
        title: 'Новый заголовок',
        source: undefined,
        reason: undefined,
        width: undefined,
        height: undefined,
        user: 'Editor',
        date: new Date('2025-03-11T10:00:00Z'),
        currentTitle: 'Вид на Кремль',
        currentSource: 'Открытка 1912 года',
        currentThumbnailUrl: '/images/thumbs/0000/0042.jpg',
        currentWidth: 1920,
        currentHeight: 1280,
        pendingImageUrl: undefined,
        isPictureDeleted: false,
        ...overrides,
    };
}

const mockEdit: PictureEdit = {
    title: 'Новое описание',
    source: 'Архив музея',
    reason: 'Нашёлся оригинал',
};

const moderatorUser = createMockUser({
    id: 3,
    login: 'moderator',
    name: 'Moderator',
    email: 'moderator@test.com',
    role: 'moder',
    permissions: { canEdit: true, canModerate: true, canAdmin: false },
});

describe('PictureDetailComponent', () => {
    let spectator: Spectator<PictureDetailComponent>;
    let pictureService: jest.Mocked<PictureService>;

    describe('with picture data', () => {
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    getPictureArticles: jest.fn().mockReturnValue(of(mockArticles)),
                    getPicturePending: jest.fn().mockReturnValue(of([])),
                    updatePicture: jest.fn(),
                    replaceFile: jest.fn(),
                    deletePicture: jest.fn(),
                    cancelPending: jest.fn(),
                    approvePending: jest.fn(),
                    rejectPending: jest.fn(),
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
            pictureService.getPictureArticles.mockReturnValue(of(mockArticles));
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

        it('should load articles for the picture', () => {
            spectator.detectChanges();
            expect(pictureService.getPictureArticles).toHaveBeenCalledWith(42);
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
            pictureService.getPictureArticles.mockReturnValue(of([]));
            spectator.detectChanges();
            const empty = spectator.query('[data-testid="detail-articles-empty"]');
            expect(empty).toBeTruthy();
            expect(empty?.textContent?.trim()).toBe('Нет');
        });

        it('should show error state when articles fail to load', () => {
            pictureService.getPictureArticles.mockReturnValue(throwError(() => new Error('Network error')));
            spectator.detectChanges();
            const error = spectator.query('[data-testid="detail-articles-error"]');
            expect(error).toBeTruthy();
            expect(error?.textContent?.trim()).toBe('Не удалось загрузить');
        });

        describe('pending banners', () => {
            it('should render all pending banners returned by backend', () => {
                pictureService.getPicturePending.mockReturnValue(
                    of([
                        createPending({ id: 1, title: 'Первый pending' }),
                        createPending({
                            id: 2,
                            user: 'Другой пользователь',
                            title: 'Второй pending',
                            pendingType: 'edit_both',
                            pendingImageUrl: '/images/pending/42_pp2.jpg',
                        }),
                    ]),
                );

                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(2);
                expect(spectator.queryAll('[data-testid="pending-banner-text"]')[0]).toHaveText('Изменение описания');
            });

            it('should show cancel button for own pending', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));

                spectator.detectChanges();

                expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeTruthy();
                expect(spectator.query('[data-testid="pending-banner-author"]')).toBeNull();
            });

            it('should show author for foreign pending to regular user', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending({ user: 'Другой пользователь' })]));

                spectator.detectChanges();

                expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Другой пользователь');
                expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
                expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeNull();
            });

            it('should open lightbox with pending image preview', () => {
                const lightbox = spectator.inject(PictureLightboxService);
                pictureService.getPicturePending.mockReturnValue(
                    of([
                        createPending({
                            pendingType: 'edit_both',
                            pendingImageUrl: '/images/pending/42_pp1.jpg',
                            width: 1024,
                            height: 768,
                        }),
                    ]),
                );

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-new-image"]');

                expect(lightbox.openWithPicture).toHaveBeenCalledWith(
                    expect.objectContaining({
                        id: 42,
                        title: 'Новый заголовок',
                        imageUrl: '/images/pending/42_pp1.jpg',
                        width: 1024,
                        height: 768,
                    }),
                );
            });

            it('should cancel own pending and reload page', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.cancelPending.mockReturnValue(of(undefined));
                const notification = spectator.inject(NotificationService);
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(pictureService.cancelPending).toHaveBeenCalledWith(1);
                expect(notification.success).toHaveBeenCalledWith('Изменение отменено');
                expect(router.navigateByUrl).toHaveBeenCalledWith('/', { skipLocationChange: true });
            });

            it('should show info notification on cancel 404 and reload page', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.cancelPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
                const notification = spectator.inject(NotificationService);
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(notification.info).toHaveBeenCalledWith('Решение по этому предложению уже принято');
                expect(notification.error).not.toHaveBeenCalled();
                expect(router.navigateByUrl).toHaveBeenCalledWith('/', { skipLocationChange: true });
            });

            it('should show error notification on cancel generic error', () => {
                pictureService.getPicturePending.mockReturnValue(of([createPending()]));
                pictureService.cancelPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
                const notification = spectator.inject(NotificationService);

                spectator.detectChanges();
                spectator.click('[data-testid="pending-banner-cancel"]');

                expect(notification.error).toHaveBeenCalledWith('Не удалось отменить изменение');
                expect(notification.info).not.toHaveBeenCalled();
            });

            it('should keep page working when pending loading fails', () => {
                pictureService.getPicturePending.mockReturnValue(throwError(() => new Error('Pending failed')));

                spectator.detectChanges();

                expect(spectator.queryAll('[data-testid="pending-banner"]')).toHaveLength(0);
                expect(spectator.query('[data-testid="detail-title"]')).toHaveText('Вид на Кремль');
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

                expect(pictureService.updatePicture).not.toHaveBeenCalled();
            });

            it('should not save texts nobody has changed', () => {
                modalService.open.mockReturnValue(
                    of({ title: mockPicture.title, source: mockPicture.source, reason: 'Просто так' }),
                );

                spectator.click('[data-testid="detail-title"]');

                expect(pictureService.updatePicture).not.toHaveBeenCalled();
                expect(notification.error).not.toHaveBeenCalled();
            });

            it('should save a source changed alone', () => {
                const edit = { ...mockEdit, title: mockPicture.title };
                modalService.open.mockReturnValue(of(edit));
                pictureService.updatePicture.mockReturnValue(of({ picture: undefined, pending: createPending() }));

                spectator.click('[data-testid="detail-title"]');

                expect(pictureService.updatePicture).toHaveBeenCalledWith(42, edit);
            });

            it('should show the new texts after a direct edit', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.updatePicture.mockReturnValue(
                    of({
                        picture: { ...mockPicture, title: 'Новое описание', source: 'Архив музея' },
                        pending: undefined,
                    }),
                );

                spectator.click('[data-testid="detail-title"]');
                spectator.detectChanges();

                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Новое описание');
                expect(spectator.query('[data-testid="detail-source"]')).toHaveExactTrimmedText('Архив музея');
                expect(notification.success).toHaveBeenCalledWith('Изменения сохранены');
            });

            it('should keep the texts and reload the requests after a request', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.updatePicture.mockReturnValue(of({ picture: undefined, pending: createPending() }));

                spectator.click('[data-testid="detail-title"]');
                spectator.detectChanges();

                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Вид на Кремль');
                expect(notification.info).toHaveBeenCalledWith('Изменение отправлено на модерацию');
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            it('should give the typed texts back when saving fails', () => {
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.updatePicture.mockReturnValue(throwError(() => new Error('Server error')));

                spectator.click('[data-testid="detail-title"]');

                expect(notification.error).toHaveBeenCalledWith('Не удалось сохранить изменения');
                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(modalService.open).toHaveBeenLastCalledWith(
                    expect.any(Function),
                    expect.objectContaining({ data: expect.objectContaining({ ...mockEdit }) as unknown }),
                );
                expect(spectator.component.isSubmitting()).toBe(false);
            });

            it('should not ask again when the picture is gone', () => {
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.updatePicture.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

                spectator.click('[data-testid="detail-title"]');

                expect(notification.error).toHaveBeenCalledWith('Не удалось сохранить изменения');
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should not open a second dialog while a change is being saved', () => {
                modalService.open.mockReturnValue(of(mockEdit));
                pictureService.updatePicture.mockReturnValue(NEVER);

                spectator.click('[data-testid="detail-title"]');
                expect(spectator.component.isSubmitting()).toBe(true);
                spectator.click('[data-testid="detail-title"]');

                expect(modalService.open).toHaveBeenCalledTimes(1);
            });
        });

        describe('file replacement', () => {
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

            beforeEach(() => {
                globalThis.URL.createObjectURL = jest.fn().mockReturnValue('blob:preview-url');
                globalThis.URL.revokeObjectURL = jest.fn();
            });

            it('should show error for non-JPEG file', () => {
                const pngFile = new File([new ArrayBuffer(100)], 'photo.png', { type: 'image/png' });
                const notification = spectator.inject(NotificationService);

                triggerFileSelect(spectator, pngFile);

                expect(notification.error).toHaveBeenCalledWith('Допустимый формат — только JPEG');
            });

            it('should show error for file exceeding 500KB', () => {
                const largeFile = createValidFile(501 * 1024);
                const notification = spectator.inject(NotificationService);

                triggerFileSelect(spectator, largeFile);

                expect(notification.error).toHaveBeenCalledWith('Максимальный размер файла — 500 КБ');
            });

            it('should open dialog for valid file', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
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
                        },
                        disableClose: true,
                    }),
                );
            });

            it('should revoke object URL on dialog cancel', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(undefined));

                triggerFileSelect(spectator, createValidFile());

                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
            });

            it('should not call replaceFile on dialog cancel', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(undefined));

                triggerFileSelect(spectator, createValidFile());

                expect(pictureService.replaceFile).not.toHaveBeenCalled();
            });

            it('should call replaceFile with the file and the texts on confirm', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const mockResult: PictureEditResult = {
                    picture: { ...mockPicture, title: 'Новое описание' },
                    pending: undefined,
                };
                pictureService.replaceFile.mockReturnValue(of(mockResult));

                const file = createValidFile();
                triggerFileSelect(spectator, file);

                expect(pictureService.replaceFile).toHaveBeenCalledWith(42, file, mockEdit);
            });

            it('should update image and title on moderator success', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const updatedPicture: Picture = {
                    ...mockPicture,
                    title: 'Новое описание',
                    imageUrl: '/images/0000/0042.jpg?v=12345',
                };
                const mockResult: PictureEditResult = { picture: updatedPicture, pending: undefined };
                pictureService.replaceFile.mockReturnValue(of(mockResult));
                const notification = spectator.inject(NotificationService);

                triggerFileSelect(spectator, createValidFile());
                spectator.detectChanges();

                expect(notification.success).toHaveBeenCalledWith('Файл заменён');
                expect(spectator.query('[data-testid="detail-title"]')).toHaveExactTrimmedText('Новое описание');
                expect(spectator.query('[data-testid="detail-image"] img')).toHaveAttribute(
                    'src',
                    '/images/0000/0042.jpg?v=12345',
                );
            });

            it('should show pending notification for regular user', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const mockResult: PictureEditResult = {
                    picture: undefined,
                    pending: createPending({
                        pendingType: 'edit_both',
                        title: 'Вид на Кремль',
                        user: 'editor',
                        pendingImageUrl: '/images/pending/42_pp1.jpg',
                    }),
                };
                pictureService.replaceFile.mockReturnValue(of(mockResult));
                const notification = spectator.inject(NotificationService);

                triggerFileSelect(spectator, createValidFile());

                expect(notification.info).toHaveBeenCalledWith('Изменение отправлено на модерацию');
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            it('should show error notification on upload failure', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValueOnce(of(mockEdit)).mockReturnValueOnce(of(undefined));
                pictureService.replaceFile.mockReturnValue(throwError(() => new Error('Upload failed')));
                const notification = spectator.inject(NotificationService);

                triggerFileSelect(spectator, createValidFile());

                expect(notification.error).toHaveBeenCalledWith('Не удалось заменить файл');
                expect(modalService.open).toHaveBeenLastCalledWith(
                    expect.any(Function),
                    expect.objectContaining({
                        data: expect.objectContaining({ ...mockEdit, previewUrl: 'blob:preview-url' }) as unknown,
                    }),
                );
                expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
            });

            it('should set uploading state during upload', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const mockResult: PictureEditResult = {
                    picture: { ...mockPicture },
                    pending: undefined,
                };
                pictureService.replaceFile.mockReturnValue(of(mockResult));

                expect(spectator.component.isSubmitting()).toBe(false);

                triggerFileSelect(spectator, createValidFile());

                // After completion, uploading should be false again
                expect(spectator.component.isSubmitting()).toBe(false);
            });

            it('should revoke object URL after upload completes', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const mockResult: PictureEditResult = {
                    picture: { ...mockPicture },
                    pending: undefined,
                };
                pictureService.replaceFile.mockReturnValue(of(mockResult));

                triggerFileSelect(spectator, createValidFile());

                expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-url');
            });

            it('should open lightbox with overridden image after replacement', () => {
                const modalService = spectator.inject(ModalService) as jest.Mocked<ModalService>;
                modalService.open.mockReturnValue(of(mockEdit));
                const updatedPicture: Picture = {
                    ...mockPicture,
                    title: 'Новое описание',
                    imageUrl: '/images/0000/0042.jpg?v=12345',
                };
                const mockResult: PictureEditResult = { picture: updatedPicture, pending: undefined };
                pictureService.replaceFile.mockReturnValue(of(mockResult));
                const lightbox = spectator.inject(PictureLightboxService);

                triggerFileSelect(spectator, createValidFile());
                spectator.detectChanges();

                spectator.component.onImageClick();
                expect(lightbox.openWithPicture).toHaveBeenCalledWith(
                    expect.objectContaining({
                        imageUrl: '/images/0000/0042.jpg?v=12345',
                        title: 'Новое описание',
                    }),
                );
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

            it('should enable delete button when no articles', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(true);
            });

            it('should disable delete button when articles are still loading', () => {
                pictureService.getPictureArticles.mockReturnValue(EMPTY);
                spectator.detectChanges();
                expect(spectator.component.canDelete()).toBe(false);
            });

            it('should ask for a reason instead of a confirmation', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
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
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of(undefined));

                spectator.component.deletePicture();

                expect(pictureService.deletePicture).not.toHaveBeenCalled();
            });

            it('should show pending notification without redirect for regular user', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                const mockResult: PictureEditResult = {
                    picture: undefined,
                    pending: createPending({
                        pendingType: 'delete',
                        title: undefined,
                        user: 'editor',
                    }),
                };
                pictureService.deletePicture.mockReturnValue(of(mockResult));

                spectator.component.deletePicture();

                expect(pictureService.deletePicture).toHaveBeenCalledWith(42, 'Повтор другой иллюстрации');
                expect(notification.info).toHaveBeenCalledWith('Запрос на удаление отправлен на модерацию');
                expect(routerNavigateSpy).not.toHaveBeenCalled();
                expect(pictureService.getPicturePending).toHaveBeenCalledTimes(2);
            });

            it('should show custom error on 409 conflict', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                pictureService.deletePicture.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

                spectator.component.deletePicture();

                expect(notification.error).toHaveBeenCalledWith(
                    'Иллюстрация используется в статьях и не может быть удалена',
                );
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should not ask again when the picture is gone', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.deletePicture.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

                spectator.component.deletePicture();

                expect(notification.error).toHaveBeenCalledWith('Не удалось удалить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(1);
            });

            it('should give the reason back when the request fails', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.deletePicture.mockReturnValue(throwError(() => new Error('Server error')));

                spectator.component.deletePicture();

                expect(notification.error).toHaveBeenCalledWith('Не удалось удалить иллюстрацию');
                expect(modalService.open).toHaveBeenCalledTimes(2);
                expect(modalService.open).toHaveBeenLastCalledWith(
                    expect.any(Function),
                    expect.objectContaining({ data: { reason: 'Повтор другой иллюстрации' } }),
                );
            });

            it('should reset isSubmitting after completion', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open.mockReturnValue(of('Повтор другой иллюстрации'));
                const mockResult: PictureEditResult = { picture: mockPicture, pending: undefined };
                pictureService.deletePicture.mockReturnValue(of(mockResult));

                expect(spectator.component.isSubmitting()).toBe(false);
                spectator.component.deletePicture();
                expect(spectator.component.isSubmitting()).toBe(false);
            });

            it('should reset isSubmitting after error', () => {
                pictureService.getPictureArticles.mockReturnValue(of([]));
                spectator.detectChanges();
                modalService.open
                    .mockReturnValueOnce(of('Повтор другой иллюстрации'))
                    .mockReturnValueOnce(of(undefined));
                pictureService.deletePicture.mockReturnValue(throwError(() => new Error('fail')));

                spectator.component.deletePicture();
                expect(spectator.component.isSubmitting()).toBe(false);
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
                    getPictureArticles: jest.fn().mockReturnValue(of(mockArticles)),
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
                    getPictureArticles: jest.fn().mockReturnValue(of(mockArticles)),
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
                    getPictureArticles: jest.fn().mockReturnValue(EMPTY),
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
        const createComponent = createComponentFactory({
            component: PictureDetailComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(PictureLightboxService),
                mockProvider(PictureService, {
                    getPictureArticles: jest.fn().mockReturnValue(of(mockArticles)),
                    getPicturePending: jest.fn().mockReturnValue(of([createPending({ user: 'Другой пользователь' })])),
                    approvePending: jest.fn().mockReturnValue(of(undefined)),
                    rejectPending: jest.fn().mockReturnValue(of(undefined)),
                    deletePicture: jest.fn(),
                }),
                mockProvider(ModalService),
                mockProvider(ConfirmationService),
                mockProvider(NotificationService),
                {
                    provide: AuthService,
                    useValue: { user$: of(moderatorUser) },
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
        });

        it('should not ask for a reason of an edit', () => {
            const modalService = spectator.inject(ModalService);
            modalService.open.mockReturnValue(of(undefined));
            spectator.detectChanges();

            spectator.click('[data-testid="detail-title"]');

            expect(modalService.open).toHaveBeenCalledWith(
                expect.any(Function),
                expect.objectContaining({ data: expect.objectContaining({ asksReason: false }) as unknown }),
            );
        });

        describe('deletion', () => {
            let confirmationService: SpyObject<ConfirmationService>;

            beforeEach(() => {
                pictureService.getPictureArticles.mockReturnValueOnce(of([]));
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

            it('should redirect and show success', () => {
                confirmationService.open.mockReturnValue(of('confirm'));
                pictureService.deletePicture.mockReturnValue(of({ picture: mockPicture, pending: undefined }));
                const navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);

                spectator.component.deletePicture();

                expect(pictureService.deletePicture).toHaveBeenCalledWith(42, undefined);
                expect(spectator.inject(NotificationService).success).toHaveBeenCalledWith('Иллюстрация удалена');
                expect(navigate).toHaveBeenCalledWith(['/pictures']);
            });
        });

        it('should show approve and reject buttons for foreign pending', () => {
            spectator.detectChanges();

            expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeTruthy();
            expect(spectator.query('[data-testid="pending-banner-reject"]')).toBeTruthy();
            expect(spectator.query('[data-testid="pending-banner-author"]')).toBeTruthy();
        });

        it('should approve pending and open pictures history', () => {
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);
            jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-approve"]');

            expect(pictureService.approvePending).toHaveBeenCalledWith(1);
            expect(notification.success).toHaveBeenCalledWith('Изменение одобрено');
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        it('should reject pending and open pictures history', () => {
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);
            jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(pictureService.rejectPending).toHaveBeenCalledWith(1);
            expect(notification.success).toHaveBeenCalledWith('Изменение отклонено');
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        it('should open pictures history on approve delete pending', () => {
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.component.runPendingAction(
                createPending({ user: 'Другой пользователь', pendingType: 'delete' }),
                'approve',
            );

            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
        });

        describe('when the picture has more than one pending', () => {
            const resolved = createPending({ id: 1, user: 'Другой пользователь' });

            function setUpRouter(): Router {
                const router = spectator.inject(Router);
                jest.spyOn(router, 'navigate').mockResolvedValue(true);
                jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
                return router;
            }

            const another = createPending({ id: 2, user: 'Третий пользователь' });

            it('should open pictures history after approve, since approval clears every pending', () => {
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'approve');

                expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
                expect(router.navigateByUrl).not.toHaveBeenCalled();
            });

            it('should reload page after reject while another foreign pending remains', () => {
                pictureService.getPicturePending.mockReturnValueOnce(of([resolved, another]));
                const router = setUpRouter();

                spectator.detectChanges();
                spectator.component.runPendingAction(resolved, 'reject');

                expect(router.navigateByUrl).toHaveBeenCalledWith('/', { skipLocationChange: true });
                expect(router.navigate).not.toHaveBeenCalled();
            });

            it('should open pictures history after reject 404 even with another foreign pending loaded', () => {
                pictureService.rejectPending.mockReturnValueOnce(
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
                    of([resolved, createPending({ id: 2, user: moderatorUser.name })]),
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
                'Решение по этому предложению уже принято, либо пользователь отменил предложение',
            );
            expect(notification.error).not.toHaveBeenCalled();
            expect(router.navigate).toHaveBeenCalledWith(['/history/pictures']);
        });

        it('should show info notification on reject 404 and open pictures history', () => {
            pictureService.rejectPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(notification.info).toHaveBeenCalledWith(
                'Решение по этому предложению уже принято, либо пользователь отменил предложение',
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

            expect(notification.error).toHaveBeenCalledWith('Не удалось одобрить изменение');
            expect(notification.info).not.toHaveBeenCalled();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('should show error notification on reject generic error and stay on page', () => {
            pictureService.rejectPending.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
            const notification = spectator.inject(NotificationService);
            const router = spectator.inject(Router);
            jest.spyOn(router, 'navigate').mockResolvedValue(true);

            spectator.detectChanges();
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(notification.error).toHaveBeenCalledWith('Не удалось отклонить изменение');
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
                    getPictureArticles: jest.fn().mockReturnValue(EMPTY),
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
                    getPictureArticles: jest.fn().mockReturnValue(EMPTY),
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
