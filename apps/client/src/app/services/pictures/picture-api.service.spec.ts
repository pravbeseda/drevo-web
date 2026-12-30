import { HttpContext, HttpErrorResponse, HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    PictureChangeRequestDto,
    PictureDto,
    PictureRequestDto,
    PictureRequestListResponseDto,
    PicturesListResponseDto,
    PictureTextsDto,
    PictureUsageDto,
} from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { Observable } from 'rxjs';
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
        canEdit: false,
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

    const texts: PictureTextsDto = { title: 'Новая подпись', source: 'Архив музея' };
    const file = new File(['jpeg'], 'photo.jpg', { type: 'image/jpeg' });

    function sentForm(request: HttpRequest<unknown>): Readonly<Record<string, unknown>> {
        return Object.fromEntries((request.body as FormData).entries());
    }

    describe('uploadPicture', () => {
        it('should POST the file with the texts and return the body as is', () => {
            let result: PictureDto | undefined;
            spectator.service.uploadPicture(file, texts).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures');
            expect(req.request.method).toBe('POST');
            expect(sentForm(req.request)).toEqual({ ...texts, file });
            req.flush(pictureDto, { status: 201, statusText: 'Created' });

            expect(result).toEqual(pictureDto);
        });
    });

    describe('updatePicture', () => {
        it('should PATCH the texts and return the body as is', () => {
            let result: PictureDto | undefined;
            spectator.service.updatePicture(123, texts).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures/123');
            expect(req.request.method).toBe('PATCH');
            expect(req.request.body).toEqual(texts);
            req.flush(pictureDto);

            expect(result).toEqual(pictureDto);
        });
    });

    describe('replaceFile', () => {
        it('should POST the file with the texts and return the body as is', () => {
            let result: PictureDto | undefined;
            spectator.service.replaceFile(123, file, texts).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures/123/file');
            expect(req.request.method).toBe('POST');
            expect(sentForm(req.request)).toEqual({ ...texts, file });
            req.flush(pictureDto);

            expect(result).toEqual(pictureDto);
        });
    });

    describe('deletePicture', () => {
        it('should DELETE the picture', () => {
            const deleted = jest.fn();
            spectator.service.deletePicture(123).subscribe(deleted);

            const req = httpController.expectOne('/api/v2/pictures/123');
            expect(req.request.method).toBe('DELETE');
            expect(req.request.body).toBeNull();
            req.flush(null, { status: 204, statusText: 'No Content' });

            expect(deleted).toHaveBeenCalledTimes(1);
        });
    });

    describe('requestChange', () => {
        it.each<[string, PictureChangeRequestDto]>([
            ['new texts', { type: 'edit', ...texts, reason: 'Нашёлся оригинал' }],
            ['a new file', { type: 'replace', ...texts, reason: 'Нашёлся оригинал', file }],
            ['a deletion', { type: 'delete', reason: 'Повтор другой иллюстрации' }],
        ])('should POST a form that asks for %s and return the body as is', (_change, request) => {
            let result: PictureRequestDto | undefined;
            spectator.service.requestChange(123, request).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/pictures/123/requests');
            expect(req.request.method).toBe('POST');
            expect(sentForm(req.request)).toEqual(request);
            req.flush(requestDto, { status: 201, statusText: 'Created' });

            expect(result).toEqual(requestDto);
        });

        /** A form has no way to say `undefined` but the word itself, which a moderator would read as the reason. */
        it('should leave the reason out when there is none', () => {
            spectator.service.requestChange(123, { type: 'edit', ...texts, reason: undefined }).subscribe();

            const req = httpController.expectOne('/api/v2/pictures/123/requests');
            expect(sentForm(req.request)).toEqual({ type: 'edit', ...texts });
            expect((req.request.body as FormData).has('reason')).toBe(false);
        });

        it('should send a source that was cleared', () => {
            spectator.service.requestChange(123, { type: 'edit', ...texts, source: '' }).subscribe();

            const req = httpController.expectOne('/api/v2/pictures/123/requests');
            expect(sentForm(req.request)).toEqual({ type: 'edit', ...texts, source: '' });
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

        it("should send the caller's context", () => {
            const context = new HttpContext();

            spectator.service.getPicturePending(123, context).subscribe();

            const req = httpController.expectOne(request => request.url === '/api/v2/picture-requests');
            expect(req.request.context).toBe(context);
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
        it('should POST the approval of the request', () => {
            const approved = jest.fn();
            spectator.service.approvePending(10).subscribe(approved);

            const req = httpController.expectOne('/api/v2/picture-requests/10/approval');
            expect(req.request.method).toBe('POST');
            req.flush(null, { status: 204, statusText: 'No Content' });

            expect(approved).toHaveBeenCalledTimes(1);
        });
    });

    describe('withdrawPending', () => {
        it('should DELETE the request', () => {
            const withdrawn = jest.fn();
            spectator.service.withdrawPending(10).subscribe(withdrawn);

            const req = httpController.expectOne('/api/v2/picture-requests/10');
            expect(req.request.method).toBe('DELETE');
            req.flush(null, { status: 204, statusText: 'No Content' });

            expect(withdrawn).toHaveBeenCalledTimes(1);
        });
    });

    describe('every write', () => {
        const writes: readonly (readonly [string, (service: PictureApiService) => Observable<unknown>])[] = [
            ['uploadPicture', service => service.uploadPicture(file, texts)],
            ['updatePicture', service => service.updatePicture(123, texts)],
            ['replaceFile', service => service.replaceFile(123, file, texts)],
            ['deletePicture', service => service.deletePicture(123)],
            ['requestChange', service => service.requestChange(123, { type: 'delete', reason: 'Повтор' })],
            ['approvePending', service => service.approvePending(10)],
            ['withdrawPending', service => service.withdrawPending(10)],
        ];

        it.each(writes)('should send the session of the reader with %s', (_name, send) => {
            send(spectator.service).subscribe();

            expect(httpController.expectOne(() => true).request.withCredentials).toBe(true);
        });

        it.each(writes)('should leave a failure of %s to the caller, without the error toast', (_name, send) => {
            let error: HttpErrorResponse | undefined;
            send(spectator.service).subscribe({ error: (err: HttpErrorResponse) => (error = err) });

            const req = httpController.expectOne(() => true);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ type: 'about:blank', status: 404 }, { status: 404, statusText: 'Not Found' });

            expect(error?.status).toBe(404);
        });
    });
});
