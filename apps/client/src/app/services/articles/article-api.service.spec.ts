import { HttpContext, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { readApiErrorBody, SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ApprovalStatusDto,
    ArticleCountsDto,
    ArticleLinkedHereResponseDto,
    ArticleSearchResponseDto,
    ModerationRequestDto,
    OpenedPageDto,
    OpenedVersionDto,
    VersionComparisonDto,
    WikiPreviewResponseDto,
} from '@drevo-web/shared';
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

    const listResponse: ArticleSearchResponseDto = {
        items: [{ id: 1, title: 'Test', highlightedTitle: null }],
        total: 1,
        page: 1,
        pageSize: 25,
        totalPages: 1,
    };

    describe('getArticle', () => {
        it.each([
            ['articles', '/api/v2/articles/7'],
            ['news', '/api/v2/news/7'],
        ] as const)('should read a page of the %s with the version it shows', (kind, url) => {
            let result: OpenedPageDto | undefined;
            spectator.service.getArticle(7, kind).subscribe(page => (result = page));

            const req = httpController.expectOne(url);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ html: '<p>Текст</p>' });

            expect(result).toEqual({ html: '<p>Текст</p>' });
        });

        it('should keep a 404 away from the error toast', () => {
            spectator.service.getArticle(7).subscribe();

            const req = httpController.expectOne('/api/v2/articles/7');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush({});
        });
    });

    describe('getVersion', () => {
        it.each([
            ['articles', '/api/v2/article-versions/70'],
            ['news', '/api/v2/news-versions/70'],
        ] as const)('should read a version of the %s', (kind, url) => {
            let result: OpenedVersionDto | undefined;
            spectator.service.getVersion(70, kind).subscribe(version => (result = version));

            const req = httpController.expectOne(url);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ html: '<p>Текст</p>', markup: 'Текст' });

            expect(result).toEqual({ html: '<p>Текст</p>', markup: 'Текст' });
        });

        it('should keep a 404 away from the error toast', () => {
            spectator.service.getVersion(70).subscribe();

            const req = httpController.expectOne('/api/v2/article-versions/70');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush({});
        });
    });

    describe('getVersionPairs', () => {
        it.each([
            ['articles', '/api/v2/article-versions/70/comparison?baseId=69'],
            ['news', '/api/v2/news-versions/70/comparison?baseId=69'],
        ] as const)('should compare two versions of the %s, leaving a failure to the caller', (kind, url) => {
            let result: VersionComparisonDto | undefined;
            spectator.service.getVersionPairs(70, 69, kind).subscribe(comparison => (result = comparison));

            const req = httpController.expectOne(url);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ markup: 'Текст', base: null });

            expect(result).toEqual({ markup: 'Текст', base: null });
        });

        it('should let the backend pick the base when none is named', () => {
            spectator.service.getVersionPairs(70).subscribe();

            httpController.expectOne('/api/v2/article-versions/70/comparison').flush({});
        });
    });

    describe('searchArticles', () => {
        it('should read a page of the articles a search finds', () => {
            let result: ArticleSearchResponseDto | undefined;
            spectator.service.searchArticles('  test ', 3, 50).subscribe(response => (result = response));

            const req = httpController.expectOne('/api/v2/articles?page=3&size=50&q=test');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(listResponse);

            expect(result).toEqual(listResponse);
        });

        it('should ask for the first page of all articles without a query', () => {
            spectator.service.searchArticles().subscribe();

            httpController.expectOne('/api/v2/articles?page=1&size=25').flush(listResponse);
        });
    });

    describe('getCounts', () => {
        it('reads the counts of the article tabs, leaving a failure to the caller', () => {
            let result: ArticleCountsDto | undefined;
            spectator.service.getCounts(42).subscribe(counts => (result = counts));

            const req = httpController.expectOne('/api/v2/articles/42/counts');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ news: 3, topics: 1 });

            expect(result).toEqual({ news: 3, topics: 1 });
        });
    });

    describe('getLinkedHere', () => {
        it('should read a page of the articles that link to a title', () => {
            let result: ArticleLinkedHereResponseDto | undefined;
            spectator.service.getLinkedHere('Target', 'lin', 2, 25).subscribe(response => (result = response));

            const req = httpController.expectOne('/api/v2/article-backlinks?title=Target&q=lin&page=2&size=25');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(listResponse);

            expect(result).toEqual(listResponse);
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
        it('should post the text to /api/v2/wiki/preview and return the answer', () => {
            const request = { kind: 'article', markup: '== Test ==\nContent' } as const;
            let result: WikiPreviewResponseDto | undefined;
            spectator.service.previewArticle(request).subscribe(response => (result = response));

            const req = httpController.expectOne('/api/v2/wiki/preview');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual(request);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ html: '<h2>Test</h2><p>Content</p>' });

            expect(result).toEqual({ html: '<h2>Test</h2><p>Content</p>' });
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

        it('reads the news history from /api/news/history', () => {
            spectator.service.getArticlesHistory({ articleId: 7 }, 'news').subscribe();

            const req = httpController.expectOne(request => request.url === '/api/news/history');
            expect(req.request.params.get('articleId')).toBe('7');
            req.flush(ok({ items: [], total: 0, page: 1, pageSize: 25, totalPages: 0 }));
        });

        it('saves a news version through /api/news/save', () => {
            spectator.service.saveArticleVersion({ versionId: 70, content: 'Текст' }, 'news').subscribe();

            const req = httpController.expectOne('/api/news/save');
            expect(req.request.body).toEqual({ versionId: 70, content: 'Текст' });
            req.flush(ok({ versionId: 71 }));
        });

        it('moderates a news version through /api/news/moderate', () => {
            spectator.service.moderateVersion({ versionId: 70, approved: 1, comment: '' }, 'news').subscribe();

            httpController.expectOne('/api/news/moderate').flush(ok({ versionId: 70, articleId: 7, approved: 1 }));
        });
    });
});
