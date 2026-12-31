import { HttpContext, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { readApiErrorBody, SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { ApprovalStatusDto, ModerationRequestDto } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { ArticleApiService } from './article-api.service';

describe('ArticleApiService', () => {
    let spectator: SpectatorService<ArticleApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: ArticleApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => {
        httpController.verify();
    });

    const createMockSearchResponse = (items: unknown[] = [], page = 1, pageSize = 25, total = 0) => ({
        success: true,
        data: {
            items,
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize) || 0,
        },
    });

    const expectSearchRequest = (
        params: { q?: string; page?: string; size?: string },
        response = createMockSearchResponse(),
    ) => {
        const req = httpController.expectOne(
            request =>
                request.url === '/api/articles/search' &&
                (!params.q || request.params.get('q') === params.q) &&
                (!params.page || request.params.get('page') === params.page) &&
                (!params.size || request.params.get('size') === params.size),
        );
        req.flush(response);
        return req;
    };

    describe('getArticle', () => {
        const mockArticleResponse = {
            success: true,
            data: {
                articleId: 123,
                versionId: 456,
                title: 'Test Article',
                content: '<p>Content</p>',
                author: 'Author',
                date: '2024-01-15T10:00:00+00:00',
                redirect: 0,
            },
        };

        it('should call HTTP GET with correct URL', () => {
            spectator.service.getArticle(123).subscribe(result => {
                expect(result).toEqual(mockArticleResponse.data);
            });

            const req = httpController.expectOne('/api/articles/show/123');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(mockArticleResponse);
        });

        it('should keep a 404 away from the error toast', () => {
            spectator.service.getArticle(123).subscribe();

            const req = httpController.expectOne('/api/articles/show/123');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush(mockArticleResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.getArticle(456).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.title).toBe('Test Article');
                done();
            });

            const req = httpController.expectOne('/api/articles/show/456');
            req.flush(mockArticleResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.getArticle(123).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/show/123');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 404 errors', done => {
            spectator.service.getArticle(999).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(404);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/show/999');
            req.flush({ success: false, error: 'Article not found' }, { status: 404, statusText: 'Not Found' });
        });
    });

    describe('getVersionShow', () => {
        const mockVersionShowResponse = {
            success: true,
            data: {
                articleId: 123,
                versionId: 789,
                title: 'Test Article Version',
                content: '<p>Formatted content</p>',
                author: 'Version Author',
                date: '2024-02-20T15:30:00+00:00',
                redirect: 0,
                new: true,
                approved: 1,
                info: 'Version info',
                comment: 'Editor comment',
            },
        };

        it('should call HTTP GET with correct URL', () => {
            spectator.service.getVersionShow(789).subscribe(result => {
                expect(result).toEqual(mockVersionShowResponse.data);
            });

            const req = httpController.expectOne('/api/articles/version-show/789');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(mockVersionShowResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.getVersionShow(789).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(789);
                expect(result.title).toBe('Test Article Version');
                done();
            });

            const req = httpController.expectOne('/api/articles/version-show/789');
            req.flush(mockVersionShowResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.getVersionShow(789).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/version-show/789');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 404 errors', done => {
            spectator.service.getVersionShow(999).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(404);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/version-show/999');
            req.flush({ success: false, error: 'Version not found' }, { status: 404, statusText: 'Not Found' });
        });
    });

    describe('getArticleVersion', () => {
        const mockVersionResponse = {
            success: true,
            data: {
                articleId: 123,
                versionId: 789,
                title: 'Test Article Version',
                content: '<p>Raw content</p>',
                author: 'Version Author',
                date: '2024-02-20T15:30:00+00:00',
                redirect: 0,
                new: true,
                approved: 1,
                info: 'Version info',
                comment: 'Editor comment',
            },
        };

        it('should keep a 404 away from the error toast', () => {
            spectator.service.getArticleVersion(789).subscribe();

            const req = httpController.expectOne('/api/articles/version/789');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush(mockVersionResponse);
        });

        it('should call HTTP GET with correct URL', () => {
            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result).toEqual(mockVersionResponse.data);
            });

            const req = httpController.expectOne('/api/articles/version/789');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(mockVersionResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(789);
                expect(result.title).toBe('Test Article Version');
                expect(result.new).toBe(true);
                expect(result.approved).toBe(1);
                expect(result.info).toBe('Version info');
                expect(result.comment).toBe('Editor comment');
                done();
            });

            const req = httpController.expectOne('/api/articles/version/789');
            req.flush(mockVersionResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.getArticleVersion(789).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/version/789');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 404 errors', done => {
            spectator.service.getArticleVersion(999).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(404);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/version/999');
            req.flush({ success: false, error: 'Version not found' }, { status: 404, statusText: 'Not Found' });
        });
    });

    describe('searchArticles', () => {
        it('should call HTTP GET with correct URL and params and extract data from wrapper', () => {
            const mockData = {
                items: [{ id: 1, title: 'Test' }],
                total: 1,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            };

            spectator.service.searchArticles('test', 1, 25).subscribe(result => {
                expect(result).toEqual(mockData);
            });

            const req = expectSearchRequest(
                { q: 'test', page: '1', size: '25' },
                createMockSearchResponse(mockData.items, 1, 25, 1),
            );

            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
        });

        it('should use default page and pageSize when not provided', () => {
            spectator.service.searchArticles('query').subscribe();

            expectSearchRequest({ q: 'query', page: '1', size: '25' });
        });

        it('should use custom page and pageSize when provided', () => {
            spectator.service.searchArticles('query', 3, 50).subscribe();

            expectSearchRequest({ page: '3', size: '50' });
        });

        it('should not include q param when query is empty', () => {
            spectator.service.searchArticles('').subscribe();

            const req = httpController.expectOne(request => {
                return (
                    request.url === '/api/articles/search' &&
                    !request.params.has('q') &&
                    request.params.get('page') === '1' &&
                    request.params.get('size') === '25'
                );
            });
            req.flush(createMockSearchResponse());
        });

        it('should not include q param when query is not provided', () => {
            spectator.service.searchArticles().subscribe();

            const req = httpController.expectOne(request => {
                return (
                    request.url === '/api/articles/search' &&
                    !request.params.has('q') &&
                    request.params.get('page') === '1' &&
                    request.params.get('size') === '25'
                );
            });
            req.flush(createMockSearchResponse());
        });
    });

    describe('getCounts', () => {
        it('reads the counts of the article tabs, leaving a failure to the caller', done => {
            spectator.service.getCounts(42).subscribe(result => {
                expect(result).toEqual({ news: 3, forum: 1 });
                done();
            });

            const req = httpController.expectOne('/api/articles/42/counts');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ success: true, data: { news: 3, forum: 1 } });
        });
    });

    describe('getLinkedHere', () => {
        const mockResponse = {
            success: true,
            data: {
                items: [{ id: 1, title: 'Linker' }],
                total: 1,
                page: 1,
                pageSize: 50,
                totalPages: 1,
            },
        };

        it('should call HTTP GET with title, q, page, size params and withCredentials', () => {
            spectator.service.getLinkedHere('Target', 'lin', 2, 25).subscribe(result => {
                expect(result).toEqual(mockResponse.data);
            });

            const req = httpController.expectOne(
                request =>
                    request.url === '/api/articles/linkedhere' &&
                    request.params.get('title') === 'Target' &&
                    request.params.get('q') === 'lin' &&
                    request.params.get('page') === '2' &&
                    request.params.get('size') === '25',
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(mockResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.getLinkedHere('Target', '', 1, 50).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/linkedhere');
            req.flush({ success: true, data: undefined });
        });
    });

    describe('saveArticleVersion', () => {
        const mockSaveResponse = {
            success: true,
            data: {
                articleId: 123,
                versionId: 999,
                title: 'Updated Article',
                content: 'New content',
                author: 'Editor',
                date: '2024-01-20T12:00:00+00:00',
                approved: 0,
            },
        };

        it('should call HTTP POST with correct URL and body', () => {
            const request = { versionId: 456, content: 'New content' };

            spectator.service.saveArticleVersion(request).subscribe(result => {
                expect(result).toEqual(mockSaveResponse.data);
            });

            const req = httpController.expectOne('/api/articles/save');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual(request);
            req.flush(mockSaveResponse);
        });

        it('should include optional info field in request body', () => {
            const request = {
                versionId: 456,
                content: 'New content',
                info: 'Version info',
            };

            spectator.service.saveArticleVersion(request).subscribe();

            const req = httpController.expectOne('/api/articles/save');
            expect(req.request.body).toEqual(request);
            req.flush(mockSaveResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.saveArticleVersion({ versionId: 456, content: 'New content' }).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(999);
                expect(result.title).toBe('Updated Article');
                expect(result.approved).toBe(0);
                done();
            });

            const req = httpController.expectOne('/api/articles/save');
            req.flush(mockSaveResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.saveArticleVersion({ versionId: 456, content: 'New content' }).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/save');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 401 errors', done => {
            spectator.service.saveArticleVersion({ versionId: 456, content: 'New content' }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(401);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/save');
            req.flush({ success: false, error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
        });

        it('should propagate HTTP 403 errors', done => {
            spectator.service.saveArticleVersion({ versionId: 456, content: 'New content' }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(403);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/save');
            req.flush({ success: false, error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
        });

        it('should propagate HTTP 500 errors', done => {
            spectator.service.saveArticleVersion({ versionId: 456, content: 'New content' }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(500);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/save');
            req.flush('Server error', {
                status: 500,
                statusText: 'Internal Server Error',
            });
        });
    });

    describe('getArticlesHistory', () => {
        const mockHistoryResponse = {
            success: true,
            data: {
                items: [
                    {
                        versionId: 1,
                        articleId: 100,
                        title: 'Test',
                        author: 'Author',
                        date: '2025-01-15T14:30:00+00:00',
                        approved: 1,
                        new: false,
                        info: '',
                        comment: '',
                    },
                ],
                total: 1,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            },
        };

        it('should call HTTP GET with correct URL and params', () => {
            spectator.service.getArticlesHistory({ page: 1, pageSize: 25 }).subscribe(result => {
                expect(result).toEqual(mockHistoryResponse.data);
            });

            const req = httpController.expectOne(
                request =>
                    request.url === '/api/articles/history' &&
                    request.params.get('page') === '1' &&
                    request.params.get('size') === '25',
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(mockHistoryResponse);
        });

        it('should include approved param when provided', () => {
            spectator.service.getArticlesHistory({ approved: 0 }).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && request.params.get('approved') === '0',
            );
            req.flush(mockHistoryResponse);
        });

        it('should pass the given context to the request', () => {
            const context = new HttpContext().set(SKIP_ERROR_NOTIFICATION, true);
            spectator.service.getArticlesHistory({}, 'news', context).subscribe();

            const req = httpController.expectOne(request => request.url === '/api/news/history');
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush(mockHistoryResponse);
        });

        it('should include author param when provided', () => {
            spectator.service.getArticlesHistory({ author: 'testuser' }).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && request.params.get('author') === 'testuser',
            );
            req.flush(mockHistoryResponse);
        });

        it('should not include approved param when undefined', () => {
            spectator.service.getArticlesHistory({}).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && !request.params.has('approved'),
            );
            req.flush(mockHistoryResponse);
        });

        it('should include articleId param when provided', () => {
            spectator.service.getArticlesHistory({ articleId: 42 }).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && request.params.get('articleId') === '42',
            );
            req.flush(mockHistoryResponse);
        });

        it('should not include articleId param when undefined', () => {
            spectator.service.getArticlesHistory({}).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && !request.params.has('articleId'),
            );
            req.flush(mockHistoryResponse);
        });

        it('should include excludeCancelled param when true', () => {
            spectator.service.getArticlesHistory({ excludeCancelled: true }).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && request.params.get('excludeCancelled') === '1',
            );
            req.flush(mockHistoryResponse);
        });

        it('should not include excludeCancelled param when false', () => {
            spectator.service.getArticlesHistory({ excludeCancelled: false }).subscribe();

            const req = httpController.expectOne(
                request => request.url === '/api/articles/history' && !request.params.has('excludeCancelled'),
            );
            req.flush(mockHistoryResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.getArticlesHistory({}).subscribe(result => {
                expect(result.items).toHaveLength(1);
                expect(result.total).toBe(1);
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/history');
            req.flush(mockHistoryResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.getArticlesHistory({}).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/history');
            req.flush({ success: true, data: undefined });
        });
    });

    describe('moderateVersion', () => {
        const mockModerationResponse = {
            success: true,
            data: {
                versionId: 200,
                articleId: 1,
                approved: 1 as ApprovalStatusDto,
                comment: 'Approved',
            },
        };

        it('should call HTTP POST with correct URL and body', () => {
            const request: ModerationRequestDto = { versionId: 200, approved: 1, comment: 'Approved' };

            spectator.service.moderateVersion(request).subscribe(result => {
                expect(result).toEqual(mockModerationResponse.data);
            });

            const req = httpController.expectOne('/api/articles/moderate');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual(request);
            req.flush(mockModerationResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.moderateVersion({ versionId: 200, approved: 1 }).subscribe(result => {
                expect(result.versionId).toBe(200);
                expect(result.articleId).toBe(1);
                expect(result.approved).toBe(1);
                expect(result.comment).toBe('Approved');
                done();
            });

            const req = httpController.expectOne('/api/articles/moderate');
            req.flush(mockModerationResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.moderateVersion({ versionId: 200, approved: 1 }).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/moderate');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 403 errors', done => {
            spectator.service.moderateVersion({ versionId: 200, approved: 1 }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(403);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/moderate');
            req.flush({ success: false, error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
        });

        it('should send request without comment when not provided', () => {
            const request: ModerationRequestDto = { versionId: 200, approved: -1 };

            spectator.service.moderateVersion(request).subscribe();

            const req = httpController.expectOne('/api/articles/moderate');
            expect(req.request.body).toEqual(request);
            req.flush(mockModerationResponse);
        });
    });

    describe('previewArticle', () => {
        const mockPreviewResponse = {
            success: true,
            data: {
                content: '<h2>Formatted</h2><p>Preview content</p>',
            },
        };

        it('should call HTTP POST with correct URL and body', () => {
            const request = { content: '== Test ==\nContent', articleId: 42 };

            spectator.service.previewArticle(request).subscribe(result => {
                expect(result).toEqual(mockPreviewResponse.data);
            });

            const req = httpController.expectOne('/api/articles/preview');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual(request);
            req.flush(mockPreviewResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.previewArticle({ content: 'test', articleId: 1 }).subscribe(result => {
                expect(result.content).toBe('<h2>Formatted</h2><p>Preview content</p>');
                done();
            });

            const req = httpController.expectOne('/api/articles/preview');
            req.flush(mockPreviewResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.previewArticle({ content: 'test', articleId: 1 }).subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/preview');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 401 errors', done => {
            spectator.service.previewArticle({ content: 'test', articleId: 1 }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(401);
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/preview');
            req.flush({ success: false, error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
        });
    });

    describe('renameArticle', () => {
        const mockRenameResponse = {
            success: true,
            data: {
                articleId: 42,
                title: 'New Title',
                oldTitle: 'Old Title',
            },
        };

        it('should call HTTP POST with correct URL and body', () => {
            spectator.service.renameArticle(42, 'New Title').subscribe(result => {
                expect(result).toEqual(mockRenameResponse.data);
            });

            const req = httpController.expectOne('/api/articles/42/rename');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({ title: 'New Title' });
            req.flush(mockRenameResponse);
        });

        it('should extract data from response wrapper', done => {
            spectator.service.renameArticle(42, 'New Title').subscribe(result => {
                expect(result.articleId).toBe(42);
                expect(result.title).toBe('New Title');
                expect(result.oldTitle).toBe('Old Title');
                done();
            });

            const req = httpController.expectOne('/api/articles/42/rename');
            req.flush(mockRenameResponse);
        });

        it('should throw when response.data is undefined', done => {
            spectator.service.renameArticle(42, 'New Title').subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/42/rename');
            req.flush({ success: true, data: undefined });
        });

        it('should propagate HTTP 409 errors (duplicate title)', done => {
            spectator.service.renameArticle(42, 'Duplicate').subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(409);
                    expect(readApiErrorBody(err)?.errorCode).toBe('TITLE_ALREADY_EXISTS');
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/42/rename');
            req.flush(
                { success: false, error: 'Title already exists', errorCode: 'TITLE_ALREADY_EXISTS' },
                { status: 409, statusText: 'Conflict' },
            );
        });
    });

    describe('error handling', () => {
        it('should throw when response.data is undefined', done => {
            spectator.service.searchArticles('test').subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/search');
            req.flush({ success: true, data: undefined });
        });

        it('should throw when response.data is missing', done => {
            spectator.service.searchArticles('test').subscribe({
                error: (err: Error) => {
                    expect(err.message).toContain('Response data is undefined');
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/search');
            req.flush({ success: false, error: 'Not found' });
        });

        it('should propagate HTTP 500 errors', done => {
            spectator.service.searchArticles('test').subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(500);
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/search');
            req.flush('Server error', {
                status: 500,
                statusText: 'Internal Server Error',
            });
        });

        it('should propagate HTTP 404 errors', done => {
            spectator.service.searchArticles('test').subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(404);
                    done();
                },
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/search');
            req.flush('Not found', {
                status: 404,
                statusText: 'Not Found',
            });
        });
    });
    describe('findArticleByTitle', () => {
        it('should call HTTP GET with the title param', done => {
            spectator.service.findArticleByTitle('ВИФСАИДА ГАЛИЛЕЙСКАЯ').subscribe(result => {
                expect(result).toEqual({ found: true, articleId: 42 });
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/find');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.get('title')).toBe('ВИФСАИДА ГАЛИЛЕЙСКАЯ');
            req.flush({ success: true, data: { found: true, articleId: 42 } });
        });

        it('should return the not-found payload as is', done => {
            spectator.service.findArticleByTitle('НОВАЯ').subscribe(result => {
                expect(result).toEqual({ found: false, canCreate: false, reason: 'Недостаточно прав' });
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/find');
            req.flush({
                success: true,
                data: { found: false, canCreate: false, reason: 'Недостаточно прав' },
            });
        });

        it('should percent-encode a literal plus in the title query', done => {
            // Angular's default codec leaves '+' literal, which a query string
            // (and PHP $_GET) reads as a space — corrupting a title like
            // "… (+ 1919)". The value must be sent as %2B.
            spectator.service.findArticleByTitle('СВЯТОЙ (+ 1919)').subscribe(() => {
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/find');
            expect(req.request.urlWithParams).toContain('%2B');
            expect(req.request.urlWithParams).not.toMatch(/title=[^&]*\(\+/);
            expect(req.request.params.get('title')).toBe('СВЯТОЙ (+ 1919)');
            req.flush({ success: true, data: { found: false, canCreate: true } });
        });
    });

    describe('checkEdit', () => {
        it('asks whether a version of the kind may be opened for editing, leaving the failure to the caller', done => {
            spectator.service.checkEdit('news', 70).subscribe(result => {
                expect(result).toEqual({ allowed: false, reason: 'Лимит исчерпан' });
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/news/edit-check');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.params.get('versionId')).toBe('70');
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ success: true, data: { allowed: false, reason: 'Лимит исчерпан' } });
        });

        it('asks about creating a page of the kind when no version is named', done => {
            spectator.service.checkEdit('articles').subscribe(result => {
                expect(result).toEqual({ allowed: true });
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/articles/edit-check');
            expect(req.request.params.has('versionId')).toBe(false);
            req.flush({ success: true, data: { allowed: true } });
        });
    });

    describe('createArticle', () => {
        const mockCreateResponse = {
            success: true,
            data: {
                articleId: 555,
                versionId: 777,
                title: 'НОВАЯ СТАТЬЯ',
                author: 'Author',
                date: '2024-01-20T12:00:00+00:00',
                approved: 0,
            },
        };

        it('should call HTTP POST with the create body', done => {
            const request = { title: 'НОВАЯ СТАТЬЯ', content: 'Текст', info: 'Новая статья' };

            spectator.service.createArticle(request).subscribe(result => {
                expect(result).toEqual(mockCreateResponse.data);
                done();
            });

            const req = httpController.expectOne('/api/articles/create');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual(request);
            req.flush(mockCreateResponse);
        });

        it('should propagate the 409 duplicate payload', done => {
            spectator.service.createArticle({ title: 'НОВАЯ', content: 'Текст' }).subscribe({
                error: (err: HttpErrorResponse) => {
                    expect(err.status).toBe(409);
                    expect(err.error).toMatchObject({ data: { articleId: 321 } });
                    done();
                },
            });

            const req = httpController.expectOne('/api/articles/create');
            req.flush(
                {
                    success: false,
                    error: 'Статья с таким названием уже существует',
                    errorCode: 'DUPLICATE_TITLE',
                    data: { articleId: 321 },
                },
                { status: 409, statusText: 'Conflict' },
            );
        });
    });

    describe('news pages', () => {
        const ok = (data: unknown) => ({ success: true, data });

        it('reads a news item from /api/news/show', () => {
            spectator.service.getArticle(7, 'news').subscribe();

            httpController.expectOne('/api/news/show/7').flush(ok({ articleId: 7 }));
        });

        it('reads a news version from /api/news/version-show', () => {
            spectator.service.getVersionShow(70, 'news').subscribe();

            httpController.expectOne('/api/news/version-show/70').flush(ok({ versionId: 70 }));
        });

        it('reads the news history from /api/news/history', () => {
            spectator.service.getArticlesHistory({ articleId: 7 }, 'news').subscribe();

            const req = httpController.expectOne(request => request.url === '/api/news/history');
            expect(req.request.params.get('articleId')).toBe('7');
            req.flush(ok({ items: [], total: 0, page: 1, pageSize: 25, totalPages: 0 }));
        });

        it('reads a news version for editing from /api/news/version', () => {
            spectator.service.getArticleVersion(70, 'news').subscribe();

            httpController.expectOne('/api/news/version/70').flush(ok({ versionId: 70 }));
        });

        it('saves a news version through /api/news/save', () => {
            spectator.service.saveArticleVersion({ versionId: 70, content: 'Текст' }, 'news').subscribe();

            const req = httpController.expectOne('/api/news/save');
            expect(req.request.body).toEqual({ versionId: 70, content: 'Текст' });
            req.flush(ok({ versionId: 71 }));
        });

        it('previews a news text through /api/news/preview', () => {
            spectator.service.previewArticle({ content: 'Текст', articleId: 0 }, 'news').subscribe();

            httpController.expectOne('/api/news/preview').flush(ok({ content: '<p>Текст</p>' }));
        });

        it('moderates a news version through /api/news/moderate', () => {
            spectator.service.moderateVersion({ versionId: 70, approved: 1, comment: '' }, 'news').subscribe();

            httpController.expectOne('/api/news/moderate').flush(ok({ versionId: 70, articleId: 7, approved: 1 }));
        });

        it('reads two news versions from /api/news/versionpairs', () => {
            spectator.service.getVersionPairs(70, 69, 'news').subscribe();

            const req = httpController.expectOne(request => request.url === '/api/news/versionpairs');
            expect(req.request.params.get('version1')).toBe('70');
            expect(req.request.params.get('version2')).toBe('69');
            req.flush(ok({ current: {}, previous: {} }));
        });
    });
});
