import { HttpContext, HttpErrorResponse, HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import {
    PictureDto,
    PictureEdit,
    PictureRequestDto,
    PictureRequestListResponseDto,
    PicturesListResponseDto,
    PictureUsageDto,
} from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { PictureApiService } from './picture-api.service';

describe('PictureApiService', () => {
    let spectator: SpectatorService<PictureApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: PictureApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => {
        httpController.verify();
    });

    const createListResponse = <T>(items: readonly T[] = [], page = 1, pageSize = 25) => ({
        items,
        total: items.length,
        page,
        pageSize,
        totalPages: 1,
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

    /** What the v1 writes answer. */
    const pictureV1Dto = {
        pic_id: 123,
        pic_folder: '004',
        pic_title: 'Храм Христа Спасителя',
        pic_source: 'Открытка 1912 года',
        pic_user: 'Иван Иванов',
        pic_date: '2025-03-10 14:30:00',
        pic_width: 800,
        pic_height: 600,
    };

    const pendingV1Dto = { pp_id: 10, pending: true };

    describe('getPictures', () => {
        const isList = (request: HttpRequest<unknown>): boolean => request.url === '/api/v2/pictures';

        it('should GET a page of the search and return the body as is', () => {
            let result: PicturesListResponseDto | undefined;
            spectator.service.getPictures('  храм ', 2, 50).subscribe(dto => (result = dto));

            const req = httpController.expectOne(isList);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.toString()).toBe('page=2&size=50&q=%D1%85%D1%80%D0%B0%D0%BC');
            const response = createListResponse([pictureDto], 2, 50);
            req.flush(response);

            expect(result).toEqual(response);
        });

        it('should ask for the first page of every picture by default, without a blank query', () => {
            spectator.service.getPictures('  ').subscribe();

            const { params } = httpController.expectOne(isList).request;
            expect(params.toString()).toBe('page=1&size=25');
        });

        it('should propagate HTTP errors', () => {
            let error: HttpErrorResponse | undefined;
            spectator.service.getPictures().subscribe({ error: (err: HttpErrorResponse) => (error = err) });

            httpController.expectOne(isList).flush('', { status: 500, statusText: 'Internal Server Error' });

            expect(error?.status).toBe(500);
        });
    });

    describe('getPicturesBatch', () => {
        it('should GET the pictures by their ids', () => {
            let result: readonly PictureDto[] | undefined;
            spectator.service.getPicturesBatch([123, 124]).subscribe(items => (result = items));

            const req = httpController.expectOne(request => request.url === '/api/v2/pictures');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.toString()).toBe('ids=123,124');
            req.flush(createListResponse([pictureDto]));

            expect(result).toEqual([pictureDto]);
        });

        it('should refuse more ids than the API takes at once', () => {
            const ids = Array.from({ length: 51 }, (_, index) => index + 1);

            expect(() => spectator.service.getPicturesBatch(ids)).toThrow('exceeds max 50');
        });
    });

    describe('getPicture', () => {
        it('should leave the error toast on unless the caller answers the failure itself', () => {
            spectator.service.getPicture(123).subscribe();

            const req = httpController.expectOne('/api/v2/pictures/123');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([]);
        });

        it("should send the caller's context", () => {
            const context = new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]);

            spectator.service.getPicture(123, context).subscribe();

            const req = httpController.expectOne('/api/v2/pictures/123');
            expect(req.request.context).toBe(context);
        });

        it('should GET the picture and return the body as is', () => {
            let result: PictureDto | undefined;
            spectator.service.getPicture(123).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures/123');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(pictureDto);

            expect(result).toEqual(pictureDto);
        });

        it('should propagate HTTP 404 errors', () => {
            let error: HttpErrorResponse | undefined;
            spectator.service.getPicture(999).subscribe({ error: (err: HttpErrorResponse) => (error = err) });

            httpController
                .expectOne('/api/v2/pictures/999')
                .flush({ title: 'Not Found', status: 404 }, { status: 404, statusText: 'Not Found' });

            expect(error?.status).toBe(404);
        });
    });

    const edit: PictureEdit = { title: 'Новая подпись', source: 'Архив музея', reason: 'Нашёлся оригинал' };

    describe('updatePicture', () => {
        it('should call HTTP PATCH with correct URL and body', () => {
            spectator.service.updatePicture(123, edit).subscribe(result => {
                expect((result as { pic_title: string }).pic_title).toBe('Новая подпись');
            });

            const req = httpController.expectOne('/api/pictures/123');
            expect(req.request.method).toBe('PATCH');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({
                pic_title: 'Новая подпись',
                pic_source: 'Архив музея',
                pp_reason: 'Нашёлся оригинал',
            });
            req.flush({ success: true, data: { ...pictureV1Dto, pic_title: 'Новая подпись' } });
        });

        it('should return pending DTO when regular user', done => {
            spectator.service.updatePicture(123, edit).subscribe(result => {
                expect((result as { pending: boolean }).pending).toBe(true);
                done();
            });

            const req = httpController.expectOne('/api/pictures/123');
            req.flush({ success: true, data: pendingV1Dto });
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.updatePicture(123, edit).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/pictures/123');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 403 errors', done => {
            spectator.service.updatePicture(123, edit).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(403);
                    done();
                },
            });

            const req = httpController.expectOne('/api/pictures/123');
            req.flush({ success: false, error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
        });
    });

    describe('replaceFile', () => {
        const file = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });

        function sentFormData(pictureEdit: PictureEdit): FormData {
            spectator.service.replaceFile(123, file, pictureEdit).subscribe();

            const req = httpController.expectOne('/api/pictures/123/file');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ success: true, data: pictureV1Dto });
            return req.request.body as FormData;
        }

        it('should POST the file and the texts to the /file endpoint', () => {
            const formData = sentFormData(edit);

            expect(formData.get('file')).toEqual(file);
            expect(formData.get('pic_title')).toBe('Новая подпись');
            expect(formData.get('pic_source')).toBe('Архив музея');
            expect(formData.get('pp_reason')).toBe('Нашёлся оригинал');
        });

        it('should leave the reason out when there is none', () => {
            expect(sentFormData({ ...edit, reason: undefined }).has('pp_reason')).toBe(false);
        });
    });

    describe('deletePicture', () => {
        it('should call HTTP DELETE with correct URL', () => {
            spectator.service.deletePicture(123).subscribe();

            const req = httpController.expectOne('/api/pictures/123');
            expect(req.request.method).toBe('DELETE');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ success: true, data: pictureV1Dto });
        });

        it('should send the reason of a deletion request in the body', () => {
            spectator.service.deletePicture(123, 'Повтор другой иллюстрации').subscribe();

            const req = httpController.expectOne('/api/pictures/123');
            expect(req.request.body).toEqual({ pp_reason: 'Повтор другой иллюстрации' });
            req.flush({ success: true, data: pendingV1Dto });
        });

        it('should set SKIP_ERROR_FOR_STATUSES context for 409', () => {
            spectator.service.deletePicture(123).subscribe();

            const req = httpController.expectOne('/api/pictures/123');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([409]);
            req.flush({ success: true, data: pictureV1Dto });
        });

        it('should propagate HTTP 409 errors', done => {
            spectator.service.deletePicture(123).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(409);
                    done();
                },
            });

            const req = httpController.expectOne('/api/pictures/123');
            req.flush(
                {
                    success: false,
                    error: 'Иллюстрация используется в статьях',
                    data: { articles: [{ id: 1, title: 'Статья' }] },
                },
                { status: 409, statusText: 'Conflict' },
            );
        });
    });

    describe('getPending', () => {
        const isRequests = (request: HttpRequest<unknown>): boolean => request.url === '/api/v2/picture-requests';

        it('should GET a page of the requests about every picture', () => {
            let result: PictureRequestListResponseDto | undefined;
            spectator.service.getPending(2, 50).subscribe(dto => (result = dto));

            const req = httpController.expectOne(isRequests);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.toString()).toBe('page=2&size=50');
            const response = createListResponse([requestDto], 2, 50);
            req.flush(response);

            expect(result).toEqual(response);
        });

        it('should ask for the first page by default', () => {
            spectator.service.getPending().subscribe();

            expect(httpController.expectOne(isRequests).request.params.toString()).toBe('page=1&size=25');
        });
    });

    describe('getPicturePending', () => {
        it('should GET the requests about one picture, as many as the API gives at once', () => {
            let result: readonly PictureRequestDto[] | undefined;
            spectator.service.getPicturePending(123).subscribe(items => (result = items));

            const req = httpController.expectOne(request => request.url === '/api/v2/picture-requests');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.toString()).toBe('pictureId=123&size=100');
            req.flush(createListResponse([requestDto]));

            expect(result).toEqual([requestDto]);
        });
    });

    describe('getPictureUsage', () => {
        it('should GET the articles and the news that show the picture', () => {
            const usage: PictureUsageDto = {
                articles: [{ id: 1, title: 'Статья' }],
                news: [{ id: 1328, title: 'Новость' }],
            };
            let result: PictureUsageDto | undefined;
            spectator.service.getPictureUsage(123).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures/123/usage');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(usage);

            expect(result).toEqual(usage);
        });
    });

    describe('approvePending', () => {
        it('should call HTTP POST with correct URL', () => {
            spectator.service.approvePending(10).subscribe();

            const req = httpController.expectOne('/api/pictures/pending/10/approve');
            expect(req.request.method).toBe('POST');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404, 409]);
            expect(req.request.withCredentials).toBe(true);
            req.flush({ success: true, data: null });
        });
    });

    describe('rejectPending', () => {
        it('should call HTTP POST with correct URL', () => {
            spectator.service.rejectPending(10).subscribe();

            const req = httpController.expectOne('/api/pictures/pending/10/reject');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ success: true, data: null });
        });
    });

    describe('cancelPending', () => {
        it('should call HTTP POST with correct URL', () => {
            spectator.service.cancelPending(10).subscribe();

            const req = httpController.expectOne('/api/pictures/pending/10/cancel');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ success: true, data: null });
        });
    });
});
