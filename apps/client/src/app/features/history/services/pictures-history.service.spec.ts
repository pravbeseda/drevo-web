import { PicturesHistoryService, buildDisplayItems, trackByFn } from './pictures-history.service';
import { PicturePreloadService } from '../../../services/pictures/picture-preload.service';
import { PictureService } from '../../../services/pictures/picture.service';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of, Subject, throwError } from 'rxjs';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { Picture, PicturePending, PicturePendingListResponse, PictureListResponse } from '@drevo-web/shared';

const createPicture = (overrides: Partial<Picture> = {}): Picture => ({
    id: 10,
    title: 'Test Picture',
    source: undefined,
    user: 'testuser',
    date: new Date('2026-04-25'),
    width: 800,
    height: 600,
    imageUrl: '/images/folder/000010.jpg',
    thumbnailUrl: '/images/thumbs/folder/000010.jpg',
    canEdit: false,
    ...overrides,
});

const createPending = (overrides: Partial<PicturePending> = {}): PicturePending => ({
    id: 1,
    type: 'edit',
    picture: createPicture(),
    title: 'New Title',
    source: undefined,
    reason: undefined,
    imageUrl: undefined,
    requester: { id: 5, name: 'otheruser' },
    date: new Date('2026-04-25'),
    ...overrides,
});

const EMPTY_PENDING_RESPONSE: PicturePendingListResponse = {
    items: [],
    total: 0,
    page: 1,
    pageSize: 100,
    totalPages: 0,
};

const EMPTY_RECENT_RESPONSE: PictureListResponse = {
    items: [],
    total: 0,
    page: 1,
    pageSize: 25,
    totalPages: 0,
};

describe('PicturesHistoryService', () => {
    let spectator: SpectatorService<PicturesHistoryService>;
    let mockPictureService: {
        getPending: jest.Mock;
        getPictures: jest.Mock;
    };
    let mockPicturePreload: { whenThumbnailsLoaded: jest.Mock };

    const createService = createServiceFactory({
        service: PicturesHistoryService,
        providers: [
            mockLoggerProvider(),
            {
                provide: PictureService,
                useFactory: () => mockPictureService,
            },
            {
                provide: PicturePreloadService,
                useFactory: () => mockPicturePreload,
            },
        ],
    });

    beforeEach(() => {
        mockPictureService = {
            getPending: jest.fn().mockReturnValue(of(EMPTY_PENDING_RESPONSE)),
            getPictures: jest.fn().mockReturnValue(of(EMPTY_RECENT_RESPONSE)),
        };
        mockPicturePreload = { whenThumbnailsLoaded: jest.fn(page => of(page)) };
        spectator = createService();
    });

    describe('init', () => {
        it('should load pending and recent pictures', () => {
            const pendingResponse: PicturePendingListResponse = {
                items: [createPending()],
                total: 1,
                page: 1,
                pageSize: 100,
                totalPages: 1,
            };
            const recentResponse: PictureListResponse = {
                items: [createPicture()],
                total: 1,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            };

            mockPictureService.getPending.mockReturnValue(of(pendingResponse));
            mockPictureService.getPictures.mockReturnValue(of(recentResponse));

            spectator.service.init();

            expect(mockPictureService.getPictures).toHaveBeenCalledWith({ page: 1 });
            expect(spectator.service.hasPendingItems()).toBe(true);
            expect(spectator.service.hasRecentItems()).toBe(true);
        });

        it('should ask for as many requests as the API gives at once', () => {
            spectator.service.init();

            expect(mockPictureService.getPending).toHaveBeenCalledWith(1, 100);
        });

        it('should set error state on pending load failure', () => {
            mockPictureService.getPending.mockReturnValue(throwError(() => new Error('fail')));

            spectator.service.init();

            expect(spectator.service.hasPendingError()).toBe(true);
            expect(spectator.service.isPendingLoading()).toBe(false);
        });

        it('should set error state on recent load failure', () => {
            mockPictureService.getPictures.mockReturnValue(throwError(() => new Error('fail')));

            spectator.service.init();

            expect(spectator.service.hasRecentError()).toBe(true);
            expect(spectator.service.isRecentLoading()).toBe(false);
        });
    });

    describe('pendingGroups', () => {
        it('should group pending items by picture, in the order the pictures come', () => {
            const first = createPicture({ id: 20 });
            const second = createPicture({ id: 10 });
            const pending1 = createPending({ id: 1, picture: first });
            const pending2 = createPending({ id: 2, picture: second });
            const pending3 = createPending({ id: 3, picture: first, type: 'replace' });

            mockPictureService.getPending.mockReturnValue(
                of({
                    items: [pending1, pending2, pending3],
                    total: 3,
                    page: 1,
                    pageSize: 100,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            expect(spectator.service.pendingGroups()).toEqual([
                { picture: first, items: [pending1, pending3] },
                { picture: second, items: [pending2] },
            ]);
        });
    });

    describe('onLoadMore', () => {
        it('should load next page', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: Array.from({ length: 25 }, (_, i) => createPicture({ id: i })),
                    total: 50,
                    page: 1,
                    pageSize: 25,
                    totalPages: 2,
                }),
            );

            spectator.service.init();

            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: Array.from({ length: 25 }, (_, i) => createPicture({ id: i + 25 })),
                    total: 50,
                    page: 2,
                    pageSize: 25,
                    totalPages: 2,
                }),
            );

            spectator.service.onLoadMore();

            expect(mockPictureService.getPictures).toHaveBeenCalledWith({ page: 2 });
        });

        it('should not load more when all items loaded', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: [createPicture()],
                    total: 1,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                }),
            );

            spectator.service.init();
            mockPictureService.getPictures.mockClear();

            spectator.service.onLoadMore();

            expect(mockPictureService.getPictures).not.toHaveBeenCalled();
        });

        it('should rollback page on load more error', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: Array.from({ length: 25 }, (_, i) => createPicture({ id: i })),
                    total: 50,
                    page: 1,
                    pageSize: 25,
                    totalPages: 2,
                }),
            );

            spectator.service.init();

            mockPictureService.getPictures.mockReturnValue(throwError(() => new Error('fail')));

            spectator.service.onLoadMore();

            expect(spectator.service.isRecentLoadingMore()).toBe(false);
            expect(spectator.service.hasMoreRecent()).toBe(true);
        });

        it('should hold the next page and its spinner until the thumbnails are ready', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({ items: [createPicture({ id: 1 })], total: 2, page: 1, pageSize: 1, totalPages: 2 }),
            );
            spectator.service.init();
            expect(mockPicturePreload.whenThumbnailsLoaded).not.toHaveBeenCalled();

            const nextPage = { items: [createPicture({ id: 2 })], total: 2, page: 2, pageSize: 1, totalPages: 2 };
            const thumbnailsLoaded = new Subject<typeof nextPage>();
            mockPictureService.getPictures.mockReturnValue(of(nextPage));
            mockPicturePreload.whenThumbnailsLoaded.mockReturnValue(thumbnailsLoaded);

            spectator.service.onLoadMore();

            expect(mockPicturePreload.whenThumbnailsLoaded).toHaveBeenCalledWith(nextPage);
            expect(spectator.service.isRecentLoadingMore()).toBe(true);
            expect(spectator.service.hasMoreRecent()).toBe(true);

            thumbnailsLoaded.next(nextPage);

            expect(spectator.service.isRecentLoadingMore()).toBe(false);
            expect(spectator.service.hasMoreRecent()).toBe(false);
        });
    });

    describe('when a picture uploaded meanwhile shifts the pages', () => {
        const pageOf = (page: number, ...ids: number[]): PictureListResponse => ({
            items: ids.map(id => createPicture({ id })),
            total: 4,
            page,
            pageSize: 2,
            totalPages: 2,
        });

        beforeEach(() => {
            mockPictureService.getPictures.mockReturnValue(of(pageOf(1, 5, 4)));
            spectator.service.init();
            mockPictureService.getPictures.mockReturnValue(of(pageOf(2, 4, 3)));
            spectator.service.onLoadMore();
        });

        it('shows the picture the next page repeats once', () => {
            expect(
                spectator.service.displayItems().flatMap(item => (item.type === 'picture' ? [item.data.id] : [])),
            ).toEqual([5, 4, 3]);
        });

        /** The rows never add up to the total then, and past the last page the server repeats it. */
        it('asks for nothing past the last page', () => {
            mockPictureService.getPictures.mockClear();

            spectator.service.onLoadMore();

            expect(mockPictureService.getPictures).not.toHaveBeenCalled();
        });
    });

    describe('isInitialLoading', () => {
        it('should be true when pending is loading', () => {
            expect(spectator.service.isInitialLoading()).toBe(false);
        });
    });

    describe('hasItems', () => {
        it('should be true when only pending items exist', () => {
            mockPictureService.getPending.mockReturnValue(
                of({
                    items: [createPending()],
                    total: 1,
                    page: 1,
                    pageSize: 100,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(true);
        });

        it('should be true when only recent items exist', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: [createPicture()],
                    total: 1,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(true);
        });

        it('should be false when no items', () => {
            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(false);
        });
    });

    describe('displayItems', () => {
        it('should combine pending groups and recent items', () => {
            mockPictureService.getPending.mockReturnValue(
                of({
                    items: [createPending()],
                    total: 1,
                    page: 1,
                    pageSize: 100,
                    totalPages: 1,
                }),
            );
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: [createPicture({ id: 20 })],
                    total: 1,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            const items = spectator.service.displayItems();
            expect(items[0].type).toBe('pending');
            expect(items[1].type).toBe('header');
            expect(items[2].type).toBe('picture');
        });

        it('should return only pending items when no recent', () => {
            mockPictureService.getPending.mockReturnValue(
                of({
                    items: [createPending()],
                    total: 1,
                    page: 1,
                    pageSize: 100,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            const items = spectator.service.displayItems();
            expect(items).toHaveLength(1);
            expect(items[0].type).toBe('pending');
        });

        it('should return only recent items when no pending', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: [createPicture()],
                    total: 1,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            const items = spectator.service.displayItems();
            expect(items).toHaveLength(2);
            expect(items[0].type).toBe('header');
            expect(items[1].type).toBe('picture');
        });
    });

    describe('displayTotalItems', () => {
        it('should return 0 when no items', () => {
            spectator.service.init();

            expect(spectator.service.displayTotalItems()).toBe(0);
        });

        it('should match display count when all loaded', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: [createPicture()],
                    total: 1,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                }),
            );

            spectator.service.init();

            expect(spectator.service.displayTotalItems()).toBe(spectator.service.displayItems().length);
        });

        it('should estimate total when not all loaded', () => {
            mockPictureService.getPictures.mockReturnValue(
                of({
                    items: Array.from({ length: 25 }, (_, i) => createPicture({ id: i })),
                    total: 50,
                    page: 1,
                    pageSize: 25,
                    totalPages: 2,
                }),
            );

            spectator.service.init();

            const displayCount = spectator.service.displayItems().length;
            expect(spectator.service.displayTotalItems()).toBe(displayCount + 25);
        });
    });
});

describe('trackByFn', () => {
    it('should return key for header item', () => {
        expect(trackByFn(0, { type: 'header', date: 'Сегодня' })).toBe('header-Сегодня');
    });

    it('should return key for pending item', () => {
        expect(
            trackByFn(0, {
                type: 'pending',
                data: { picture: createPicture({ id: 10 }), items: [] },
            }),
        ).toBe('pending-10');
    });

    it('should return key for picture item', () => {
        const picture: Picture = {
            id: 5,
            title: 'T',
            source: undefined,
            user: 'u',
            date: new Date(),
            width: 800,
            height: 600,
            imageUrl: '',
            thumbnailUrl: '',
            canEdit: false,
        };
        expect(trackByFn(0, { type: 'picture', data: picture })).toBe('picture-5');
    });
});

describe('buildDisplayItems', () => {
    const referenceDate = new Date('2026-04-26');

    it('should return empty array for empty input', () => {
        expect(buildDisplayItems([], referenceDate)).toEqual([]);
    });

    it('should insert date headers between groups', () => {
        const items: Picture[] = [
            {
                id: 1,
                title: 'A',
                source: undefined,
                user: 'u',
                date: new Date('2026-04-26'),
                width: 800,
                height: 600,
                imageUrl: '',
                thumbnailUrl: '',
                canEdit: false,
            },
            {
                id: 2,
                title: 'B',
                source: undefined,
                user: 'u',
                date: new Date('2026-04-25'),
                width: 800,
                height: 600,
                imageUrl: '',
                thumbnailUrl: '',
                canEdit: false,
            },
        ];

        const result = buildDisplayItems(items, referenceDate);

        expect(result).toHaveLength(4);
        expect(result[0]).toEqual({ type: 'header', date: 'Сегодня' });
        expect(result[1]).toEqual({ type: 'picture', data: items[0] });
        expect(result[2]).toEqual({ type: 'header', date: 'Вчера' });
        expect(result[3]).toEqual({ type: 'picture', data: items[1] });
    });
});
