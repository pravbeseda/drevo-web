import { NewsApiService } from './news-api.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { NewsListResponseDto, PageSectionDto } from '@drevo-web/shared';

describe('NewsApiService', () => {
    let spectator: SpectatorService<NewsApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: NewsApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => httpController.verify());

    describe('getTopics', () => {
        it('reads the news sections', done => {
            const sections: readonly PageSectionDto[] = [{ id: 3, name: 'Церковь' }];

            spectator.service.getTopics().subscribe(result => {
                expect(result).toEqual(sections);
                done();
            });

            const req = httpController.expectOne('/api/v2/news-sections');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ items: sections });
        });
    });

    describe('getNewsList', () => {
        const list: NewsListResponseDto = {
            items: [{ id: 5, title: 'Новость', publishedOn: '2026-11-05', section: { id: 3, name: 'Церковь' } }],
            total: 1,
            page: 2,
            pageSize: 25,
            totalPages: 1,
        };

        it('reads a page of the news about an article', done => {
            spectator.service.getNewsList({ articleId: 42 }, 2, 25).subscribe(result => {
                expect(result).toEqual(list);
                done();
            });

            const req = httpController.expectOne('/api/v2/news?articleId=42&page=2&size=25');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(list);
        });

        it('reads a page of the news linked to a title that has no article', done => {
            spectator.service.getNewsList({ title: 'НОВАЯ СТАТЬЯ' }, 1, 25).subscribe(result => {
                expect(result).toEqual(list);
                done();
            });

            const req = httpController.expectOne(request => request.url === '/api/v2/news');
            expect(req.request.params.keys()).toEqual(['linksTo', 'page', 'size']);
            expect(req.request.params.get('linksTo')).toBe('НОВАЯ СТАТЬЯ');
            req.flush(list);
        });
    });

    describe('createNews', () => {
        it('creates a news item, leaving its errors to the form', done => {
            const request = { title: 'Новость', newsDate: '2026-11-05', topic: 3, content: 'Текст' };
            const created = { articleId: 7, versionId: 70, title: 'Новость', author: 'a', date: 'd', approved: 0 };

            spectator.service.createNews(request).subscribe(result => {
                expect(result).toEqual(created);
                done();
            });

            const req = httpController.expectOne('/api/news/create');
            expect(req.request.method).toBe('POST');
            expect(req.request.body).toEqual(request);
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ success: true, data: created });
        });
    });

    describe('updateMeta', () => {
        it('changes the meta of a news item, leaving its errors to the form', done => {
            const meta = { articleId: 7, title: 'Новость', newsDate: '2026-11-05', topics: [3], rank: 4, numlist: 0 };

            spectator.service.updateMeta(7, { rank: 4 }).subscribe(result => {
                expect(result).toEqual(meta);
                done();
            });

            const req = httpController.expectOne('/api/news/7/meta');
            expect(req.request.method).toBe('POST');
            expect(req.request.body).toEqual({ rank: 4 });
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ success: true, data: meta });
        });
    });
});
