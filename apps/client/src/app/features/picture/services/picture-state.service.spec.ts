import { PicturePreloadService } from '../../../services/pictures/picture-preload.service';
import { PictureService } from '../../../services/pictures/picture.service';
import { PictureStateService } from './picture-state.service';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { Picture, PictureListResponse } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of, Subject, throwError } from 'rxjs';

const DEBOUNCE_TIME_MS = 500;

describe('PicturesStateService', () => {
    let spectator: SpectatorService<PictureStateService>;
    let pictureService: jest.Mocked<PictureService>;
    let picturePreload: jest.Mocked<PicturePreloadService>;

    const makePicture = (id: number): Picture => ({
        id,
        title: `Picture ${id}`,
        source: undefined,
        user: 'user',
        date: new Date(),
        width: 800,
        height: 600,
        imageUrl: `/images/001/${String(id).padStart(6, '0')}.jpg`,
        thumbnailUrl: `/images/thumbs/001/${String(id).padStart(6, '0')}.jpg`,
        canEdit: false,
    });

    const mockResponse: PictureListResponse = {
        items: Array.from({ length: 5 }, (_, i) => makePicture(i + 1)),
        total: 20,
        page: 1,
        pageSize: 5,
        totalPages: 4,
    };

    const createService = createServiceFactory({
        service: PictureStateService,
        mocks: [PictureService, PicturePreloadService],
        providers: [mockLoggerProvider()],
    });

    beforeEach(() => {
        jest.useFakeTimers();
        spectator = createService();
        pictureService = spectator.inject(PictureService);
        picturePreload = spectator.inject(PicturePreloadService);
        picturePreload.whenThumbnailsLoaded.mockImplementation(page => of(page));
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    describe('init', () => {
        it('should load pictures on init', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(pictureService.getPictures).toHaveBeenCalledWith({ query: '', page: 1 });
            expect(spectator.service.totalItems()).toBe(20);
            expect(spectator.service.isLoading()).toBe(false);
        });

        it('should handle errors gracefully', () => {
            pictureService.getPictures.mockReturnValue(throwError(() => new Error('Network error')));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(spectator.service.totalItems()).toBe(0);
            expect(spectator.service.isLoading()).toBe(false);
        });
    });

    describe('onSearchChange', () => {
        it('should trigger search with debounce', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
            pictureService.getPictures.mockClear();

            spectator.service.onSearchChange('храм');
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(pictureService.getPictures).toHaveBeenCalledWith({ query: 'храм', page: 1 });
        });

        it('should update searchQuery signal', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));
            spectator.service.init();

            spectator.service.onSearchChange('test');

            expect(spectator.service.searchQuery()).toBe('test');
        });
    });

    describe('loadMore', () => {
        it('should load next page and append items', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            const moreResponse: PictureListResponse = {
                items: Array.from({ length: 5 }, (_, i) => makePicture(i + 6)),
                total: 20,
                page: 2,
                pageSize: 5,
                totalPages: 4,
            };
            pictureService.getPictures.mockReturnValue(of(moreResponse));

            spectator.service.loadMore();

            expect(pictureService.getPictures).toHaveBeenCalledWith({ query: '', page: 2 });
            expect(spectator.service.isLoadingMore()).toBe(false);
        });

        it('should keep the pictures and ask for the same page again after a failed one', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));
            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
            pictureService.getPictures.mockReturnValue(throwError(() => new Error('Network error')));

            spectator.service.loadMore();
            spectator.service.loadMore();

            expect(spectator.service.hasResults()).toBe(true);
            expect(spectator.service.isLoadingMore()).toBe(false);
            expect(pictureService.getPictures.mock.calls.map(([params]) => params?.page)).toEqual([1, 2, 2]);
        });

        it('should not load more when all items are loaded', () => {
            const completeResponse: PictureListResponse = {
                items: Array.from({ length: 5 }, (_, i) => makePicture(i + 1)),
                total: 5,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            };
            pictureService.getPictures.mockReturnValue(of(completeResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
            pictureService.getPictures.mockClear();

            spectator.service.loadMore();

            expect(pictureService.getPictures).not.toHaveBeenCalled();
        });

        describe('when a picture uploaded meanwhile shifts the pages', () => {
            const pageOf = (page: number, totalPages: number, ...ids: number[]): PictureListResponse => ({
                items: ids.map(makePicture),
                total: totalPages * 2,
                page,
                pageSize: 2,
                totalPages,
            });
            const loadFirstPages = (secondPage: PictureListResponse): void => {
                pictureService.getPictures.mockReturnValue(of(pageOf(1, 2, 5, 4)));
                spectator.service.init();
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                spectator.service.onContainerResize(1000);
                pictureService.getPictures.mockReturnValue(of(secondPage));
                spectator.service.loadMore();
                pictureService.getPictures.mockClear();
            };

            it('should show the picture the next page repeats once', () => {
                loadFirstPages(pageOf(2, 2, 4, 3));

                const ids = spectator.service.rows().flatMap(row => row.items.map(item => item.picture.id));
                expect(ids).toEqual([5, 4, 3]);
            });

            /** The pictures never add up to the total then, and past the last page the server repeats it. */
            it('should ask for nothing past the last page', () => {
                loadFirstPages(pageOf(2, 2, 4, 3));

                spectator.service.loadMore();

                expect(pictureService.getPictures).not.toHaveBeenCalled();
            });

            it('should ask for the page the upload added at the end', () => {
                loadFirstPages(pageOf(2, 3, 4, 3));

                spectator.service.loadMore();

                expect(spectator.service.totalItems()).toBe(6);
                expect(pictureService.getPictures).toHaveBeenCalledWith({ query: '', page: 3 });
            });
        });

        describe('while the thumbnails of the next page are loading', () => {
            const nextPage: PictureListResponse = {
                items: Array.from({ length: 5 }, (_, i) => makePicture(i + 6)),
                total: 20,
                page: 2,
                pageSize: 5,
                totalPages: 4,
            };
            let thumbnailsLoaded: Subject<PictureListResponse>;

            const loadedPictures = (): number =>
                spectator.service.rows().reduce((sum, row) => sum + row.items.length, 0);

            beforeEach(() => {
                pictureService.getPictures.mockReturnValue(of(mockResponse));
                spectator.service.init();
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                spectator.service.onContainerResize(1000);

                thumbnailsLoaded = new Subject();
                pictureService.getPictures.mockReturnValue(of(nextPage));
                picturePreload.whenThumbnailsLoaded.mockReturnValue(thumbnailsLoaded);
                spectator.service.loadMore();
            });

            it('should keep the spinner on and the page out of the gallery', () => {
                expect(picturePreload.whenThumbnailsLoaded).toHaveBeenCalledWith(nextPage);
                expect(spectator.service.isLoadingMore()).toBe(true);
                expect(loadedPictures()).toBe(5);
            });

            it('should not ask for another page', () => {
                pictureService.getPictures.mockClear();

                spectator.service.loadMore();

                expect(pictureService.getPictures).not.toHaveBeenCalled();
            });

            it('should add the page once they are ready', () => {
                thumbnailsLoaded.next(nextPage);
                thumbnailsLoaded.complete();

                expect(spectator.service.isLoadingMore()).toBe(false);
                expect(loadedPictures()).toBe(10);
            });

            it('should drop the page when the search changes', () => {
                spectator.service.onSearchChange('храм');

                expect(spectator.service.isLoadingMore()).toBe(false);
                expect(thumbnailsLoaded.observed).toBe(false);
            });

            it('should still add the page when the edit leaves the search as it was', () => {
                spectator.service.onSearchChange(' ');
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

                expect(spectator.service.isLoadingMore()).toBe(true);

                thumbnailsLoaded.next(nextPage);
                thumbnailsLoaded.complete();

                expect(loadedPictures()).toBe(10);
            });
        });

        describe('while a changed search waits for its first page', () => {
            let firstPage: Subject<PictureListResponse>;

            beforeEach(() => {
                pictureService.getPictures.mockReturnValue(of(mockResponse));
                spectator.service.init();
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                spectator.service.loadMore();

                firstPage = new Subject();
                pictureService.getPictures.mockReturnValue(firstPage);
                spectator.service.onSearchChange('храм');
                pictureService.getPictures.mockClear();
            });

            it('should not ask for a page during the debounce', () => {
                spectator.service.loadMore();

                expect(pictureService.getPictures).not.toHaveBeenCalled();
            });

            it('should not ask for a page while the first one is on its way', () => {
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                pictureService.getPictures.mockClear();

                spectator.service.loadMore();

                expect(pictureService.getPictures).not.toHaveBeenCalled();
            });

            it('should not ask for a page when the previous search answers during the next debounce', () => {
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                spectator.service.onSearchChange('храмы');
                firstPage.next(mockResponse);
                pictureService.getPictures.mockClear();

                spectator.service.loadMore();

                expect(pictureService.getPictures).not.toHaveBeenCalled();
            });

            it('should ask for page 2 of the new search once its first page arrives', () => {
                jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
                firstPage.next(mockResponse);
                pictureService.getPictures.mockReturnValue(of(mockResponse));
                pictureService.getPictures.mockClear();

                spectator.service.loadMore();

                expect(pictureService.getPictures).toHaveBeenCalledWith({ query: 'храм', page: 2 });
            });
        });
    });

    describe('rows', () => {
        it('should return empty rows when container width is 0', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(spectator.service.rows()).toEqual([]);
        });

        it('should build rows when container width is set', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);
            spectator.service.onContainerResize(1000);

            const rows = spectator.service.rows();
            expect(rows.length).toBeGreaterThan(0);

            const totalItems = rows.reduce((sum, row) => sum + row.items.length, 0);
            expect(totalItems).toBe(5);
        });
    });

    describe('hasResults / showNoResults', () => {
        it('should report hasResults when pictures are loaded', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));

            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(spectator.service.hasResults()).toBe(true);
            expect(spectator.service.showNoResults()).toBe(false);
        });

        it('should report showNoResults when search returns empty', () => {
            pictureService.getPictures.mockReturnValue(of(mockResponse));
            spectator.service.init();
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            const emptyResponse: PictureListResponse = {
                items: [],
                total: 0,
                page: 1,
                pageSize: 25,
                totalPages: 0,
            };
            pictureService.getPictures.mockReturnValue(of(emptyResponse));

            spectator.service.onSearchChange('nonexistent');
            jest.advanceTimersByTime(DEBOUNCE_TIME_MS);

            expect(spectator.service.hasResults()).toBe(false);
            expect(spectator.service.showNoResults()).toBe(true);
        });
    });
});
