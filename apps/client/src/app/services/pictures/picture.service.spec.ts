import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import {
    Picture,
    PictureDto,
    PictureEdit,
    PicturePending,
    PictureRequestDto,
    PicturesListResponseDto,
    PictureUsage,
} from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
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
        canEdit: false,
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
        canEdit: false,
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

    /** The one value a stream emits at once. */
    function emitted<T>(source$: Observable<T>): T | undefined {
        let value: T | undefined;
        source$.subscribe(next => (value = next));
        return value;
    }

    /** What a stream fails with at once. */
    function failed(source$: Observable<unknown>): unknown {
        let failure: unknown;
        source$.subscribe({ error: (error: unknown) => (failure = error) });
        return failure;
    }

    /** A problem without a type of its own is `about:blank`. */
    function problem(status: number, type?: string, details?: object): HttpErrorResponse {
        return new HttpErrorResponse({
            status,
            error: {
                type: type ? `https://drevo-info.ru/problems/${type}` : 'about:blank',
                title: 'What went wrong',
                status,
                ...details,
            },
        });
    }

    const usage: PictureUsage = {
        articles: [{ id: 1, title: 'Статья' }],
        news: [{ id: 1328, title: 'Новость' }],
    };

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

        it('should say when the reader may change the texts at once', () => {
            pictureApiService.getPicture.mockReturnValue(of({ ...pictureDto, canEdit: true }));

            expect(emitted(spectator.service.getPicture(123))).toEqual({ ...picture, canEdit: true });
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

    const texts = { title: edit.title, source: edit.source };
    const file = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });

    describe('uploadPicture', () => {
        it('should send the file with the texts and answer the new picture', () => {
            pictureApiService.uploadPicture.mockReturnValue(of(pictureDto));

            expect(emitted(spectator.service.uploadPicture(file, texts))).toEqual({ status: 'uploaded', picture });
            expect(pictureApiService.uploadPicture).toHaveBeenCalledWith(file, texts);
        });

        it('should keep a refusal of the file apart from one no field answers for', () => {
            const errors = {
                title: ['Подпись слишком короткая', 'Второе'],
                source: ['Укажите источник иллюстрации'],
                file: ['Недопустимый формат файла. Разрешён только JPEG'],
            };
            pictureApiService.uploadPicture.mockReturnValue(
                throwError(() => problem(422, 'picture-refused', { errors })),
            );

            expect(emitted(spectator.service.uploadPicture(file, texts))).toEqual({
                status: 'refused',
                errors: {
                    title: 'Подпись слишком короткая',
                    source: 'Укажите источник иллюстрации',
                    file: 'Недопустимый формат файла. Разрешён только JPEG',
                    other: undefined,
                },
            });
        });

        it('should explain a refusal to a restricted account', () => {
            pictureApiService.uploadPicture.mockReturnValue(throwError(() => problem(403, 'account-restricted')));

            expect(emitted(spectator.service.uploadPicture(file, texts))).toEqual({
                status: 'refused',
                errors: {
                    title: undefined,
                    source: undefined,
                    file: undefined,
                    other: 'Ваш аккаунт ограничен: добавлять иллюстрации нельзя.',
                },
            });
        });

        it.each([401, 413, 500, 503])('should pass a %d on', status => {
            const failure = problem(status);
            pictureApiService.uploadPicture.mockReturnValue(throwError(() => failure));

            expect(failed(spectator.service.uploadPicture(file, texts))).toBe(failure);
        });
    });

    describe('updatePicture', () => {
        it('should send the texts without the reason', () => {
            pictureApiService.updatePicture.mockReturnValue(of(pictureDto));

            expect(emitted(spectator.service.updatePicture(123, edit))).toEqual({ status: 'changed' });
            expect(pictureApiService.updatePicture).toHaveBeenCalledWith(123, texts);
        });

        it('should tell that the texts can no longer be changed at once', () => {
            pictureApiService.updatePicture.mockReturnValue(throwError(() => problem(403, 'picture-not-editable')));

            expect(emitted(spectator.service.updatePicture(123, edit))).toEqual({ status: 'not-editable' });
        });
    });

    describe('replaceFile', () => {
        it('should send the file with the texts, without the reason', () => {
            pictureApiService.replaceFile.mockReturnValue(of(pictureDto));

            expect(emitted(spectator.service.replaceFile(123, file, edit))).toEqual({ status: 'changed' });
            expect(pictureApiService.replaceFile).toHaveBeenCalledWith(123, file, texts);
        });
    });

    describe('sendingPictures', () => {
        const sending = (): readonly number[] => [...spectator.service.sendingPictures()];

        it.each<readonly [string, keyof PictureApiService, () => Observable<unknown>]>([
            ['new texts', 'updatePicture', () => spectator.service.updatePicture(123, edit)],
            ['a new file', 'replaceFile', () => spectator.service.replaceFile(123, file, edit)],
            ['a request for a change', 'requestChange', () => spectator.service.requestEdit(123, edit)],
            ['a deletion', 'deletePicture', () => spectator.service.deletePicture(123)],
            ['a request for a deletion', 'requestChange', () => spectator.service.requestDeletion(123, 'Повтор')],
        ])('should hold the picture until %s is answered', (_what, method, send) => {
            const answer = new Subject<unknown>();
            (pictureApiService[method] as jest.Mock).mockReturnValue(answer);

            const sent$ = send();
            expect(sending()).toEqual([]);

            sent$.subscribe();
            expect(sending()).toEqual([123]);

            answer.next(pictureDto);
            answer.complete();
            expect(sending()).toEqual([]);
        });

        it('should let the picture go when sending fails, and keep the others', () => {
            pictureApiService.updatePicture.mockReturnValueOnce(NEVER);
            const answer = new Subject<PictureDto>();
            pictureApiService.updatePicture.mockReturnValueOnce(answer);
            spectator.service.updatePicture(7, edit).subscribe();
            spectator.service.updatePicture(123, edit).subscribe({ error: () => undefined });
            expect(sending()).toEqual([7, 123]);

            answer.error(new Error('offline'));

            expect(sending()).toEqual([7]);
        });
    });

    describe('changed$ and requested$', () => {
        let announced: Picture[];
        let requested: number[];

        beforeEach(() => {
            announced = [];
            requested = [];
            spectator.service.changed$.subscribe(changed => announced.push(changed));
            spectator.service.requested$.subscribe(id => requested.push(id));
        });

        it('should announce a picture with new texts or a new file', () => {
            pictureApiService.updatePicture.mockReturnValue(of(pictureDto));
            pictureApiService.replaceFile.mockReturnValue(of({ ...pictureDto, title: 'Новый файл' }));

            spectator.service.updatePicture(123, edit).subscribe();
            spectator.service.replaceFile(123, file, edit).subscribe();

            expect(announced).toEqual([picture, { ...picture, title: 'Новый файл' }]);
            expect(requested).toEqual([]);
        });

        it('should announce the picture a moderator is asked to change or delete', () => {
            pictureApiService.requestChange.mockReturnValue(of(requestDto));

            spectator.service.requestEdit(123, edit).subscribe();
            spectator.service.requestDeletion(124, 'Повтор').subscribe();

            expect(requested).toEqual([123, 124]);
            expect(announced).toEqual([]);
        });

        it('should stay silent about what was not done', () => {
            pictureApiService.updatePicture.mockReturnValue(throwError(() => problem(403, 'picture-not-editable')));
            pictureApiService.requestChange.mockReturnValue(throwError(() => problem(403, 'account-restricted')));
            pictureApiService.deletePicture.mockReturnValue(of(undefined));

            spectator.service.updatePicture(123, edit).subscribe();
            spectator.service.requestEdit(123, edit).subscribe();
            spectator.service.requestDeletion(123, 'Повтор').subscribe();
            spectator.service.deletePicture(123).subscribe();

            expect(announced).toEqual([]);
            expect(requested).toEqual([]);
        });
    });

    describe('requestEdit', () => {
        it('should ask a moderator for the texts', () => {
            pictureApiService.requestChange.mockReturnValue(of(requestDto));

            expect(emitted(spectator.service.requestEdit(123, edit))).toEqual({ status: 'requested' });
            expect(pictureApiService.requestChange).toHaveBeenCalledWith(123, { type: 'edit', ...edit });
        });

        it('should ask a moderator for the file with the texts', () => {
            pictureApiService.requestChange.mockReturnValue(of({ ...requestDto, type: 'replace' }));

            expect(emitted(spectator.service.requestEdit(123, edit, file))).toEqual({ status: 'requested' });
            expect(pictureApiService.requestChange).toHaveBeenCalledWith(123, { type: 'replace', ...edit, file });
        });
    });

    describe('deletePicture', () => {
        it('should delete the picture', () => {
            pictureApiService.deletePicture.mockReturnValue(of(undefined));

            expect(emitted(spectator.service.deletePicture(123))).toEqual({ status: 'deleted' });
            expect(pictureApiService.deletePicture).toHaveBeenCalledWith(123);
        });
    });

    describe('requestDeletion', () => {
        it('should ask a moderator for the deletion and give the reason', () => {
            pictureApiService.requestChange.mockReturnValue(of({ ...requestDto, type: 'delete' }));

            expect(emitted(spectator.service.requestDeletion(123, 'Повтор'))).toEqual({ status: 'requested' });
            expect(pictureApiService.requestChange).toHaveBeenCalledWith(123, { type: 'delete', reason: 'Повтор' });
        });
    });

    describe('a write that did not go through', () => {
        type Write = readonly [
            name: string,
            request:
                | 'approvePending'
                | 'deletePicture'
                | 'replaceFile'
                | 'requestChange'
                | 'updatePicture'
                | 'withdrawPending',
            send: () => Observable<unknown>,
        ];

        const updatePicture: Write = [
            'updatePicture',
            'updatePicture',
            () => spectator.service.updatePicture(123, edit),
        ];
        const replaceFile: Write = ['replaceFile', 'replaceFile', () => spectator.service.replaceFile(123, file, edit)];
        const requestEdit: Write = ['requestEdit', 'requestChange', () => spectator.service.requestEdit(123, edit)];
        const deletePicture: Write = ['deletePicture', 'deletePicture', () => spectator.service.deletePicture(123)];
        const requestDeletion: Write = [
            'requestDeletion',
            'requestChange',
            () => spectator.service.requestDeletion(123, 'Повтор'),
        ];
        const approvePending: Write = ['approvePending', 'approvePending', () => spectator.service.approvePending(10)];
        const withdrawPending: Write = [
            'withdrawPending',
            'withdrawPending',
            () => spectator.service.withdrawPending(10),
        ];

        const changes = [updatePicture, replaceFile, requestEdit, deletePicture, requestDeletion];
        const decisions = [approvePending, withdrawPending];

        it.each(changes)('should turn a refused %s into the first message of each field', (_name, request, send) => {
            const errors = {
                title: ['Подпись слишком короткая', 'Второе'],
                source: ['Источник слишком длинный'],
                reason: ['Укажите причину'],
                file: ['Нужен файл JPEG'],
            };
            pictureApiService[request].mockReturnValue(throwError(() => problem(422, 'picture-refused', { errors })));

            expect(emitted(send())).toEqual({
                status: 'refused',
                errors: {
                    title: 'Подпись слишком короткая',
                    source: 'Источник слишком длинный',
                    reason: 'Укажите причину',
                    other: 'Нужен файл JPEG',
                },
            });
        });

        it.each(changes)('should explain to a restricted account why %s was refused', (_name, request, send) => {
            pictureApiService[request].mockReturnValue(throwError(() => problem(403, 'account-restricted')));

            expect(emitted(send())).toEqual({
                status: 'refused',
                errors: {
                    title: undefined,
                    source: undefined,
                    reason: undefined,
                    other: 'Ваш аккаунт ограничен: изменять иллюстрации нельзя.',
                },
            });
        });

        it.each([deletePicture, requestDeletion, approvePending])(
            'should name the pages %s was refused for',
            (_name, request, send) => {
                pictureApiService[request].mockReturnValue(throwError(() => problem(409, 'picture-in-use', usage)));

                expect(emitted(send())).toEqual({ status: 'in-use', usage });
            },
        );

        it.each(decisions)('should fail %s when the reader has no right to it', (_name, request, send) => {
            const failure = problem(403);
            pictureApiService[request].mockReturnValue(throwError(() => failure));

            expect(failed(send())).toBe(failure);
        });

        describe.each([...changes, ...decisions])('%s', (_name, request, send) => {
            it.each([401, 404, 500])('should pass a %d on', status => {
                const failure = problem(status);
                pictureApiService[request].mockReturnValue(throwError(() => failure));

                expect(failed(send())).toBe(failure);
            });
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

            const context = new HttpContext();

            expect(emitted(spectator.service.getPicturePending(123, context))).toEqual([pending]);
            expect(pictureApiService.getPicturePending).toHaveBeenCalledWith(123, context);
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
        it('should approve the request', () => {
            pictureApiService.approvePending.mockReturnValue(of(undefined));

            expect(emitted(spectator.service.approvePending(10))).toEqual({ status: 'done' });
            expect(pictureApiService.approvePending).toHaveBeenCalledWith(10);
        });
    });

    describe('withdrawPending', () => {
        it('should withdraw the request', () => {
            pictureApiService.withdrawPending.mockReturnValue(of(undefined));

            expect(emitted(spectator.service.withdrawPending(10))).toEqual({ status: 'done' });
            expect(pictureApiService.withdrawPending).toHaveBeenCalledWith(10);
        });
    });

    describe('counts invalidation', () => {
        const decisions = ['approvePending', 'withdrawPending'] as const;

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

        it('should leave the counts alone when the picture to be deleted is in use', () => {
            const invalidated = jest.fn();
            spectator.inject(CountsInvalidationService).invalidated$.subscribe(invalidated);
            pictureApiService.approvePending.mockReturnValue(throwError(() => problem(409, 'picture-in-use', usage)));

            expect(emitted(spectator.service.approvePending(10))).toMatchObject({ status: 'in-use' });
            expect(invalidated).not.toHaveBeenCalled();
        });
    });

    describe('getPictureUsage', () => {
        it('should answer the articles and the news that show the picture', () => {
            pictureApiService.getPictureUsage.mockReturnValue(of(usage));

            expect(emitted(spectator.service.getPictureUsage(123))).toEqual(usage);
            expect(pictureApiService.getPictureUsage).toHaveBeenCalledWith(123);
        });
    });
});
