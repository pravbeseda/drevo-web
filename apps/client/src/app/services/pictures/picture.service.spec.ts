import { HttpContext } from '@angular/common/http';
import {
    Picture,
    PictureChangeSentV1Dto,
    PictureDto,
    PictureEdit,
    PicturePending,
    PictureRequestDto,
    PicturesListResponseDto,
    PictureUsage,
    PictureV1Dto,
} from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { Observable, of, throwError } from 'rxjs';
import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { PictureApiService } from './picture-api.service';
import { PictureService } from './picture.service';

describe('PictureService', () => {
    let spectator: SpectatorService<PictureService>;
    let pictureApiService: jest.Mocked<PictureApiService>;

    const createService = createServiceFactory({
        service: PictureService,
        mocks: [PictureApiService],
    });

    beforeEach(() => {
        spectator = createService();
        pictureApiService = spectator.inject(PictureApiService);
    });

    const pictureDto: PictureDto = {
        id: 123,
        title: 'Храм Христа Спасителя',
        highlightedTitle: null,
        source: 'Открытка 1912 года',
        imageUrl: '/images/004/000123.jpg?v=1741617000',
        thumbnailUrl: '/images/thumbs/004/000123.jpg?v=1741617000',
        width: 800,
        height: 600,
        uploader: { id: 7, name: 'Иван Иванов' },
        uploadedAt: '2025-03-10T14:30:00+00:00',
    };

    const picture: Picture = {
        id: 123,
        title: 'Храм Христа Спасителя',
        highlightedTitle: undefined,
        source: 'Открытка 1912 года',
        user: 'Иван Иванов',
        date: new Date('2025-03-10T14:30:00Z'),
        width: 800,
        height: 600,
        imageUrl: '/images/004/000123.jpg?v=1741617000',
        thumbnailUrl: '/images/thumbs/004/000123.jpg?v=1741617000',
    };

    const requestDto: PictureRequestDto = {
        id: 10,
        type: 'edit',
        picture: pictureDto,
        title: 'Новая подпись',
        source: 'Архив музея',
        imageUrl: null,
        reason: 'Нашёлся оригинал',
        requester: { id: 8, name: 'Пётр Петров' },
        requestedAt: '2025-03-11T10:00:00+00:00',
    };

    const pending: PicturePending = {
        id: 10,
        type: 'edit',
        picture,
        title: 'Новая подпись',
        source: 'Архив музея',
        reason: 'Нашёлся оригинал',
        imageUrl: undefined,
        requester: { id: 8, name: 'Пётр Петров' },
        date: new Date('2025-03-11T10:00:00Z'),
    };

    /** The same picture, as the v1 writes answer it. */
    const pictureV1Dto: PictureV1Dto = {
        pic_id: 123,
        pic_folder: '004',
        pic_title: 'Храм Христа Спасителя',
        pic_source: 'Открытка 1912 года',
        pic_user: 'Иван Иванов',
        pic_date: '2025-03-10T14:30:00+00:00',
        pic_width: 800,
        pic_height: 600,
    };

    const sentToModerator: PictureChangeSentV1Dto = { pending: true };

    /** The one value a stream emits at once. */
    function emitted<T>(source$: Observable<T>): T | undefined {
        let value: T | undefined;
        source$.subscribe(next => (value = next));
        return value;
    }

    describe('getPictures', () => {
        const listDto: PicturesListResponseDto = {
            items: [pictureDto],
            total: 100,
            page: 1,
            pageSize: 25,
            totalPages: 4,
        };

        it('should pass the search and the page on', () => {
            pictureApiService.getPictures.mockReturnValue(of(listDto));

            spectator.service.getPictures({ query: 'храм', page: 2, pageSize: 50 }).subscribe();

            expect(pictureApiService.getPictures).toHaveBeenCalledWith('храм', 2, 50);
        });

        it('should ask for the first page of every picture by default', () => {
            pictureApiService.getPictures.mockReturnValue(of(listDto));

            spectator.service.getPictures().subscribe();

            expect(pictureApiService.getPictures).toHaveBeenCalledWith('', 1, 25);
        });

        it('should map the page to the model', () => {
            pictureApiService.getPictures.mockReturnValue(of(listDto));

            expect(emitted(spectator.service.getPictures())).toEqual({ ...listDto, items: [picture] });
        });

        it('should keep what the search highlighted', () => {
            const found = { ...pictureDto, highlightedTitle: '<mark>Храм</mark> Христа Спасителя' };
            pictureApiService.getPictures.mockReturnValue(of({ ...listDto, items: [found] }));

            expect(emitted(spectator.service.getPictures({ query: 'храм' }))?.items[0].highlightedTitle).toBe(
                '<mark>Храм</mark> Христа Спасителя',
            );
        });
    });

    describe('getPicture', () => {
        it("should pass the id and the caller's context to the API layer", () => {
            pictureApiService.getPicture.mockReturnValue(of(pictureDto));
            const context = new HttpContext();

            spectator.service.getPicture(123, context).subscribe();

            expect(pictureApiService.getPicture).toHaveBeenCalledWith(123, context);
        });

        it('should map the picture to the model', () => {
            pictureApiService.getPicture.mockReturnValue(of(pictureDto));

            expect(emitted(spectator.service.getPicture(123))).toEqual(picture);
        });

        it('should have no source when nobody has given one, and no name for an account without it', () => {
            pictureApiService.getPicture.mockReturnValue(
                of({ ...pictureDto, source: null, uploader: { id: 7, name: null } }),
            );

            expect(emitted(spectator.service.getPicture(123))).toEqual({ ...picture, source: undefined, user: '' });
        });
    });

    describe('getPicturesBatch', () => {
        it('should tell the found pictures from the ids that are not there', () => {
            pictureApiService.getPicturesBatch.mockReturnValue(of([pictureDto]));

            expect(emitted(spectator.service.getPicturesBatch([123, 999]))).toEqual({
                items: [picture],
                notFoundIds: [999],
            });
            expect(pictureApiService.getPicturesBatch).toHaveBeenCalledWith([123, 999]);
        });

        /** The API refuses the whole batch for one id that cannot be. */
        it('should not ask for ids no picture can have, and say they are not there', () => {
            pictureApiService.getPicturesBatch.mockReturnValue(of([pictureDto]));

            expect(emitted(spectator.service.getPicturesBatch([0, 123, 12345678901, 1e23]))).toEqual({
                items: [picture],
                notFoundIds: [0, 12345678901, 1e23],
            });
            expect(pictureApiService.getPicturesBatch).toHaveBeenCalledWith([123]);
        });

        it.each([[[]], [[0]]])('should answer %j without a request', ids => {
            expect(emitted(spectator.service.getPicturesBatch(ids))).toEqual({ items: [], notFoundIds: ids });
            expect(pictureApiService.getPicturesBatch).not.toHaveBeenCalled();
        });
    });

    const edit: PictureEdit = { title: 'Новая подпись', source: 'Архив музея', reason: 'Нашёлся оригинал' };

    describe('updatePicture', () => {
        it('should send the texts and answer the changed picture', () => {
            pictureApiService.updatePicture.mockReturnValue(of(pictureV1Dto));

            expect(emitted(spectator.service.updatePicture(123, edit))).toEqual({ picture });
            expect(pictureApiService.updatePicture).toHaveBeenCalledWith(123, edit);
        });

        it('should answer no picture when the change went to a moderator', () => {
            pictureApiService.updatePicture.mockReturnValue(of(sentToModerator));

            expect(emitted(spectator.service.updatePicture(123, edit))).toEqual({ picture: undefined });
        });

        it('should pad the id in the addresses of the files', () => {
            pictureApiService.updatePicture.mockReturnValue(of({ ...pictureV1Dto, pic_id: 5, pic_folder: '001' }));

            expect(emitted(spectator.service.updatePicture(5, edit))?.picture).toMatchObject({
                imageUrl: '/images/001/000005.jpg?v=1741617000',
                thumbnailUrl: '/images/thumbs/001/000005.jpg?v=1741617000',
            });
        });
    });

    describe('replaceFile', () => {
        const file = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });

        it('should send the file with the texts and answer the changed picture', () => {
            pictureApiService.replaceFile.mockReturnValue(of(pictureV1Dto));

            expect(emitted(spectator.service.replaceFile(123, file, edit))).toEqual({ picture });
            expect(pictureApiService.replaceFile).toHaveBeenCalledWith(123, file, edit);
        });

        it('should answer no picture when the file went to a moderator', () => {
            pictureApiService.replaceFile.mockReturnValue(of(sentToModerator));

            expect(emitted(spectator.service.replaceFile(123, file, edit))).toEqual({ picture: undefined });
        });
    });

    describe('deletePicture', () => {
        it('should pass the reason on and answer the deleted picture', () => {
            pictureApiService.deletePicture.mockReturnValue(of(pictureV1Dto));

            expect(emitted(spectator.service.deletePicture(123, 'Повтор'))).toEqual({ picture });
            expect(pictureApiService.deletePicture).toHaveBeenCalledWith(123, 'Повтор');
        });

        it('should answer no picture when the deletion went to a moderator', () => {
            pictureApiService.deletePicture.mockReturnValue(of(sentToModerator));

            expect(emitted(spectator.service.deletePicture(123, 'Повтор'))).toEqual({ picture: undefined });
        });
    });

    describe('getPending', () => {
        it('should map a page of requests to the model', () => {
            const page = { total: 1, page: 1, pageSize: 25, totalPages: 1 };
            pictureApiService.getPending.mockReturnValue(of({ ...page, items: [requestDto] }));

            expect(emitted(spectator.service.getPending())).toEqual({ ...page, items: [pending] });
        });
    });

    describe('getPicturePending', () => {
        it('should map the requests about one picture', () => {
            pictureApiService.getPicturePending.mockReturnValue(of([requestDto]));

            expect(emitted(spectator.service.getPicturePending(123))).toEqual([pending]);
            expect(pictureApiService.getPicturePending).toHaveBeenCalledWith(123);
        });

        it('should give the file a replacement asks for', () => {
            const replacement: PictureRequestDto = {
                ...requestDto,
                type: 'replace',
                imageUrl: '/images/pending/123_pp10.jpg',
            };
            pictureApiService.getPicturePending.mockReturnValue(of([replacement]));

            expect(emitted(spectator.service.getPicturePending(123))).toEqual([
                {
                    ...pending,
                    type: 'replace',
                    imageUrl: '/images/pending/123_pp10.jpg',
                },
            ]);
        });

        it('should leave out what a deletion does not ask for', () => {
            const deletion: PictureRequestDto = {
                ...requestDto,
                type: 'delete',
                title: null,
                source: null,
                requester: { id: 8, name: null },
            };
            pictureApiService.getPicturePending.mockReturnValue(of([deletion]));

            expect(emitted(spectator.service.getPicturePending(123))).toEqual([
                {
                    ...pending,
                    type: 'delete',
                    title: undefined,
                    source: undefined,
                    requester: { id: 8, name: '' },
                },
            ]);
        });
    });

    describe('approvePending', () => {
        it('should delegate to pictureApiService', () => {
            pictureApiService.approvePending.mockReturnValue(of(undefined));

            spectator.service.approvePending(10).subscribe();

            expect(pictureApiService.approvePending).toHaveBeenCalledWith(10);
        });
    });

    describe('rejectPending', () => {
        it('should delegate to pictureApiService', () => {
            pictureApiService.rejectPending.mockReturnValue(of(undefined));

            spectator.service.rejectPending(10).subscribe();

            expect(pictureApiService.rejectPending).toHaveBeenCalledWith(10);
        });
    });

    describe('cancelPending', () => {
        it('should delegate to pictureApiService', () => {
            pictureApiService.cancelPending.mockReturnValue(of(undefined));

            spectator.service.cancelPending(10).subscribe();

            expect(pictureApiService.cancelPending).toHaveBeenCalledWith(10);
        });
    });

    describe('counts invalidation', () => {
        const decisions = ['approvePending', 'rejectPending', 'cancelPending'] as const;

        it.each(decisions)('should invalidate the counts after %s succeeds', decision => {
            const invalidated = jest.fn();
            spectator.inject(CountsInvalidationService).invalidated$.subscribe(invalidated);
            pictureApiService[decision].mockReturnValue(of(undefined));

            spectator.service[decision](10).subscribe();

            expect(invalidated).toHaveBeenCalledTimes(1);
        });

        it.each(decisions)('should leave the counts alone when %s fails', decision => {
            const invalidated = jest.fn();
            spectator.inject(CountsInvalidationService).invalidated$.subscribe(invalidated);
            pictureApiService[decision].mockReturnValue(throwError(() => new Error('offline')));

            spectator.service[decision](10).subscribe({ error: () => undefined });

            expect(invalidated).not.toHaveBeenCalled();
        });
    });

    describe('getPictureUsage', () => {
        it('should answer the articles and the news that show the picture', () => {
            const usage: PictureUsage = {
                articles: [{ id: 1, title: 'Статья' }],
                news: [{ id: 1328, title: 'Новость' }],
            };
            pictureApiService.getPictureUsage.mockReturnValue(of(usage));

            expect(emitted(spectator.service.getPictureUsage(123))).toEqual(usage);
            expect(pictureApiService.getPictureUsage).toHaveBeenCalledWith(123);
        });
    });
});
