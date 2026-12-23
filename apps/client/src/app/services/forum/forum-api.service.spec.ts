import { ForumApiService } from './forum-api.service';
import { HttpContext, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ForumCreatedTopicDto,
    ForumMessageTopicDto,
    ForumMessageV1Dto,
    ForumPostedMessageDto,
    ForumReadStateDto,
    ForumSectionsResponseDto,
    ForumTopicDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
    ForumUnreadCountDto,
} from '@drevo-web/shared';

describe('ForumApiService', () => {
    let spectator: SpectatorService<ForumApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: ForumApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    const sections: ForumSectionsResponseDto = {
        items: [
            { code: 'common', name: 'Общий', description: 'Общие вопросы' },
            { code: 'articles', name: 'Статьи', description: 'Обсуждение статей' },
        ],
    };

    const topic: ForumTopicDto = {
        id: 42,
        title: 'Тема',
        section: { code: 'common', name: 'Общий' },
        article: null,
        news: null,
        author: { id: 5, name: 'Иван Иванов' },
        createdAt: '2026-01-02T00:04:05+00:00',
        pinned: false,
        replyCount: 3,
        lastMessage: null,
        unreadCount: 0,
        firstUnreadId: null,
    };

    const topicList: ForumTopicListResponseDto = {
        items: [topic],
        total: 1,
        page: 1,
        pageSize: 30,
        totalPages: 1,
    };

    const topicPage: ForumTopicPageDto = {
        topic,
        messages: {
            items: [
                {
                    id: 99,
                    parentId: null,
                    author: { id: 5, name: 'Иван Иванов' },
                    postedAt: '2026-01-03T00:04:05+00:00',
                    html: '<p>Текст</p>',
                },
            ],
            total: 1,
            page: 1,
            pageSize: 30,
            totalPages: 1,
        },
    };

    const postedMessage: ForumMessageV1Dto = {
        id: 100,
        parentId: 42,
        author: { name: 'Иван Иванов', login: 'ivan' },
        createdAt: '2026-01-03T03:04:05+03:00',
        html: '<p>Ответ</p>',
    };

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => {
        httpController.verify();
    });

    describe('getSections', () => {
        it('should GET /api/v2/forum/sections and return the body as is', () => {
            let result: ForumSectionsResponseDto | undefined;
            spectator.service.getSections().subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/forum/sections');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(sections);

            expect(result).toEqual(sections);
        });
    });

    describe('getTopics', () => {
        it('should send the section, the article and the page when given, and return the body as is', () => {
            let result: ForumTopicListResponseDto | undefined;
            spectator.service.getTopics('articles', 1234, 2).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/forum/topics?section=articles&articleId=1234&page=2');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(topicList);

            expect(result).toEqual(topicList);
        });

        it('should name the page of the news section a news item', () => {
            spectator.service.getTopics('news', 9).subscribe();

            httpController.expectOne('/api/v2/forum/topics?section=news&newsId=9').flush(topicList);
        });

        it('should keep the id of a section whose topics are about no page, rather than widen to the whole section', () => {
            spectator.service.getTopics('common', 5).subscribe();

            httpController.expectOne('/api/v2/forum/topics?section=common&articleId=5').flush(topicList);
        });

        it('should send no query at all when nothing is given', () => {
            spectator.service.getTopics().subscribe();

            httpController.expectOne('/api/v2/forum/topics').flush(topicList);
        });

        it('should keep the 400 of an unknown section away from the error toast', () => {
            spectator.service.getTopics('nope').subscribe({ error: () => undefined });

            const req = httpController.expectOne('/api/v2/forum/topics?section=nope');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([400]);
            req.flush({ title: 'Bad Request', status: 400 }, { status: 400, statusText: 'Bad Request' });
        });
    });

    describe('getTopic', () => {
        it('should GET /api/v2/forum/topics/<id> with page and anchor and return the body as is', () => {
            let result: ForumTopicPageDto | undefined;
            spectator.service.getTopic(42, 2, 99).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/forum/topics/42?page=2&anchor=99');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(topicPage);

            expect(result).toEqual(topicPage);
        });

        it('should send no query at all when neither page nor anchor is given', () => {
            spectator.service.getTopic(42).subscribe();

            httpController.expectOne('/api/v2/forum/topics/42').flush(topicPage);
        });

        it('should leave the error toast on unless the caller answers the failure itself', () => {
            spectator.service.getTopic(42).subscribe();

            const req = httpController.expectOne('/api/v2/forum/topics/42');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([]);
            req.flush(topicPage);
        });

        it("should send the caller's context", () => {
            const context = new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]);

            spectator.service.getTopic(42, undefined, undefined, context).subscribe();

            const req = httpController.expectOne('/api/v2/forum/topics/42');
            expect(req.request.context).toBe(context);
            req.flush(topicPage);
        });

        it('should send the anchor alone when there is no page', () => {
            spectator.service.getTopic(42, undefined, 99).subscribe();

            httpController.expectOne('/api/v2/forum/topics/42?anchor=99').flush(topicPage);
        });
    });

    describe('getMessageTopic', () => {
        it('should GET /api/v2/forum/messages/<id> and return the body as is', () => {
            let result: ForumMessageTopicDto | undefined;
            spectator.service.getMessageTopic(99).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/forum/messages/99');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ topicId: 42 });

            expect(result).toEqual({ topicId: 42 });
        });

        it('should keep a 404 away from the error toast', () => {
            spectator.service.getMessageTopic(99).subscribe({ error: () => undefined });

            const req = httpController.expectOne('/api/v2/forum/messages/99');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush({ title: 'Not Found', status: 404 }, { status: 404, statusText: 'Not Found' });
        });
    });

    describe('createTopic', () => {
        const created: ForumCreatedTopicDto = {
            topicId: 43,
            message: postedMessage,
            approved: true,
        };

        it('should POST the request to /api/forum/topics and unwrap data', () => {
            let result: ForumCreatedTopicDto | undefined;
            spectator.service
                .createTopic({ part: 'articles', partId: 7, title: 'Тема', text: 'Текст' })
                .subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/forum/topics');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({ part: 'articles', partId: 7, title: 'Тема', text: 'Текст' });
            req.flush({ success: true, data: created });

            expect(result).toEqual(created);
        });

        it('should leave a refused post to the caller rather than to the error toast', () => {
            spectator.service.createTopic({ part: 'common', title: 'Тема', text: 'Текст' }).subscribe();

            const req = httpController.expectOne('/api/forum/topics');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([400, 403]);
            req.flush({ success: true, data: created });
        });
    });

    describe('reply', () => {
        const posted: ForumPostedMessageDto = { message: postedMessage, approved: false };

        it('should POST the text and the parent to /api/forum/topics/<id>/messages and unwrap data', () => {
            let result: ForumPostedMessageDto | undefined;
            spectator.service.reply(42, { text: 'Ответ', parentId: 99 }).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/forum/topics/42/messages');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({ text: 'Ответ', parentId: 99 });
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([400, 403]);
            req.flush({ success: true, data: posted });

            expect(result).toEqual(posted);
        });
    });

    describe('markRead', () => {
        it('should POST the last read message to /api/forum/topics/<id>/read and unwrap data', () => {
            let result: ForumReadStateDto | undefined;
            spectator.service.markRead(42, 99).subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/forum/topics/42/read');
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({ lastMessageId: 99 });
            req.flush({ success: true, data: { unreadCount: 1, firstUnreadId: 100 } });

            expect(result).toEqual({ unreadCount: 1, firstUnreadId: 100 });
        });

        it('should keep a failure of the background write away from the error toast', () => {
            spectator.service.markRead(42, 99).subscribe({ error: () => undefined });

            const req = httpController.expectOne('/api/forum/topics/42/read');
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush({ success: false }, { status: 404, statusText: 'Not Found' });
        });
    });

    describe('getUnreadCount', () => {
        it('should GET /api/v2/forum/unread-count and return the body as is', () => {
            let result: ForumUnreadCountDto | undefined;
            spectator.service.getUnreadCount().subscribe(dto => (result = dto));

            const req = httpController.expectOne('/api/v2/forum/unread-count');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush({ unreadCount: 12 });

            expect(result).toEqual({ unreadCount: 12 });
        });

        it('should keep a failure of the background request away from the error toast', () => {
            spectator.service.getUnreadCount().subscribe({ error: () => undefined });

            const req = httpController.expectOne('/api/v2/forum/unread-count');
            expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
            req.flush(
                { type: 'https://drevo-info.ru/problems/login-unavailable', title: 'Login unavailable', status: 503 },
                { status: 503, statusText: 'Service Unavailable', headers: { 'Retry-After': '5' } },
            );
        });
    });
});
