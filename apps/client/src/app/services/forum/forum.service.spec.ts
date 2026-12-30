import { ForumApiService } from './forum-api.service';
import { ForumService } from './forum.service';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import {
    ForumMessageDto,
    ForumPostedMessageDto,
    ForumPostOutcome,
    ForumSectionsResponseDto,
    ForumTopic,
    ForumTopicDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
} from '@drevo-web/shared';
import { of, throwError } from 'rxjs';

describe('ForumService', () => {
    let spectator: SpectatorService<ForumService>;
    let forumApiService: jest.Mocked<ForumApiService>;

    const createService = createServiceFactory({
        service: ForumService,
        mocks: [ForumApiService],
    });

    beforeEach(() => {
        spectator = createService();
        forumApiService = spectator.inject(ForumApiService);
    });

    const sections: ForumSectionsResponseDto = {
        items: [{ code: 'common', name: 'Общий', description: 'Общие вопросы' }],
    };

    const topicDto: ForumTopicDto = {
        id: 42,
        title: 'Тема',
        section: { code: 'articles', name: 'О статьях' },
        article: { id: 15, title: 'Статья' },
        news: null,
        author: { id: 5, name: 'Иван Иванов' },
        createdAt: '2026-01-02T00:04:05+00:00',
        pinned: true,
        replyCount: 3,
        lastMessage: {
            id: 99,
            author: { id: 6, name: 'Пётр Петров' },
            postedAt: '2026-01-03T00:04:05+00:00',
            excerpt: 'Согласен, но в источнике иначе',
        },
        unreadCount: 3,
        firstUnreadId: 97,
    };

    const topic: ForumTopic = {
        id: 42,
        title: 'Тема',
        lastPostAt: new Date('2026-01-03T00:04:05Z'),
        pinned: true,
        author: 'Иван Иванов',
        lastAuthor: 'Пётр Петров',
        lastExcerpt: 'Согласен, но в источнике иначе',
        lastAuthorId: 6,
        article: { id: 15, title: 'Статья' },
        section: { id: 'articles', name: 'О статьях' },
        unreadCount: 3,
        firstUnreadId: 97,
    };

    const topicList: ForumTopicListResponseDto = {
        items: [topicDto],
        total: 7,
        page: 2,
        pageSize: 20,
        totalPages: 4,
    };

    const messageDto: ForumMessageDto = {
        id: 99,
        parentId: 98,
        author: { id: 5, name: 'Иван Иванов' },
        postedAt: '2026-01-03T00:04:05+00:00',
        html: '<p>Текст</p>',
        editable: true,
    };

    const topicPage: ForumTopicPageDto = {
        topic: topicDto,
        messages: {
            items: [messageDto],
            total: 5,
            page: 3,
            pageSize: 10,
            totalPages: 2,
        },
    };

    describe('getSections', () => {
        it('should name a section by its code', done => {
            forumApiService.getSections.mockReturnValue(of(sections));

            spectator.service.getSections().subscribe(result => {
                expect(result).toStrictEqual([{ id: 'common', name: 'Общий', description: 'Общие вопросы' }]);
                done();
            });
        });
    });

    describe('getTopics', () => {
        const firstTopicOf = (overrides: Partial<ForumTopicDto>): ForumTopic | undefined => {
            forumApiService.getTopics.mockReturnValue(of({ ...topicList, items: [{ ...topicDto, ...overrides }] }));
            let first: ForumTopic | undefined;
            spectator.service.getTopics().subscribe(result => (first = result.items[0]));
            return first;
        };

        it('should pass the params to the API layer', () => {
            forumApiService.getTopics.mockReturnValue(of(topicList));

            spectator.service.getTopics('articles', 15, 2).subscribe();

            expect(forumApiService.getTopics).toHaveBeenCalledWith('articles', 15, 2);
        });

        it('should map the topics and carry the pagination through unchanged', done => {
            forumApiService.getTopics.mockReturnValue(of(topicList));

            spectator.service.getTopics().subscribe(result => {
                expect(result).toStrictEqual({ items: [topic], total: 7, page: 2, pageSize: 20, totalPages: 4 });
                done();
            });
        });

        it('should take the news item for the page a topic of the news hangs off', () => {
            const news = firstTopicOf({
                section: { code: 'news', name: 'О новостях' },
                article: null,
                news: { id: 9, title: 'Престольный праздник' },
            });

            expect(news?.article).toEqual({ id: 9, title: 'Престольный праздник' });
            expect(news?.section).toEqual({ id: 'news', name: 'О новостях' });
        });

        it('should map a topic about no page, with no message and nothing unread', () => {
            expect(
                firstTopicOf({ article: null, author: null, lastMessage: null, unreadCount: 0, firstUnreadId: null }),
            ).toStrictEqual({
                ...topic,
                author: '',
                lastPostAt: undefined,
                lastAuthor: undefined,
                lastExcerpt: undefined,
                lastAuthorId: undefined,
                article: undefined,
                unreadCount: 0,
                firstUnreadId: undefined,
            });
        });

        it('should map a last message of a guest, with no text of its own', () => {
            expect(
                firstTopicOf({
                    lastMessage: {
                        id: 99,
                        author: { id: null, name: 'Гость' },
                        postedAt: '2026-01-03T00:04:05+00:00',
                        excerpt: '',
                    },
                }),
            ).toStrictEqual({ ...topic, lastAuthor: 'Гость', lastAuthorId: undefined, lastExcerpt: undefined });
        });

        it('should map an account without a name to an empty one', () => {
            const nameless = firstTopicOf({
                author: { id: 5, name: null },
                lastMessage: {
                    id: 99,
                    author: { id: 6, name: null },
                    postedAt: '2026-01-03T00:04:05+00:00',
                    excerpt: 'Согласен',
                },
            });

            expect(nameless?.author).toBe('');
            expect(nameless?.lastAuthor).toBeUndefined();
            expect(nameless?.lastAuthorId).toBe(6);
        });
    });

    describe('getMessageTopic', () => {
        it('should answer the id of the topic the message belongs to', done => {
            forumApiService.getMessageTopic.mockReturnValue(of({ topicId: 42 }));

            spectator.service.getMessageTopic(99).subscribe(topicId => {
                expect(forumApiService.getMessageTopic).toHaveBeenCalledWith(99);
                expect(topicId).toBe(42);
                done();
            });
        });
    });

    describe('getTopic', () => {
        it('should pass the params to the API layer', () => {
            forumApiService.getTopic.mockReturnValue(of(topicPage));

            spectator.service.getTopic(42, 3, 99).subscribe();

            expect(forumApiService.getTopic).toHaveBeenCalledWith(42, 3, 99, undefined);
        });

        it("should pass the caller's context to the API layer", () => {
            forumApiService.getTopic.mockReturnValue(of(topicPage));
            const context = new HttpContext();

            spectator.service.getTopic(42, undefined, undefined, context).subscribe();

            expect(forumApiService.getTopic).toHaveBeenCalledWith(42, undefined, undefined, context);
        });

        it('should map the topic and its messages', done => {
            forumApiService.getTopic.mockReturnValue(of(topicPage));

            spectator.service.getTopic(42).subscribe(result => {
                expect(result).toStrictEqual({
                    topic,
                    messages: {
                        items: [
                            {
                                id: 99,
                                parentId: 98,
                                author: { id: 5, name: 'Иван Иванов' },
                                createdAt: new Date('2026-01-03T00:04:05Z'),
                                html: '<p>Текст</p>',
                                editable: true,
                            },
                        ],
                        total: 5,
                        page: 3,
                        pageSize: 10,
                        totalPages: 2,
                    },
                });
                done();
            });
        });

        it('should map a message that answers no other, and a guest with no name', done => {
            const items = [{ ...messageDto, parentId: null, author: { id: null, name: null } }];
            forumApiService.getTopic.mockReturnValue(of({ ...topicPage, messages: { ...topicPage.messages, items } }));

            spectator.service.getTopic(42).subscribe(result => {
                expect(result.messages.items[0]).toStrictEqual({
                    id: 99,
                    parentId: undefined,
                    author: { id: undefined, name: '' },
                    createdAt: new Date('2026-01-03T00:04:05Z'),
                    html: '<p>Текст</p>',
                    editable: true,
                });
                done();
            });
        });
    });

    describe('markRead', () => {
        it('should pass the topic and the message to the API layer and map the answer', done => {
            forumApiService.markRead.mockReturnValue(of({ unreadCount: 2, firstUnreadId: 101 }));

            spectator.service.markRead(42, 100).subscribe(state => {
                expect(forumApiService.markRead).toHaveBeenCalledWith(42, 100);
                expect(state).toStrictEqual({ unreadCount: 2, firstUnreadId: 101 });
                done();
            });
        });

        it('should map a topic with nothing left unread', done => {
            forumApiService.markRead.mockReturnValue(of({ unreadCount: 0, firstUnreadId: null }));

            spectator.service.markRead(42, 101).subscribe(state => {
                expect(state).toStrictEqual({ unreadCount: 0, firstUnreadId: undefined });
                done();
            });
        });
    });

    describe('getUnreadCount', () => {
        it('should answer the number the API layer returns', done => {
            forumApiService.getUnreadCount.mockReturnValue(of({ unreadCount: 12 }));

            spectator.service.getUnreadCount().subscribe(count => {
                expect(count).toBe(12);
                done();
            });
        });
    });

    describe('getMessageSource', () => {
        it('should answer the markup with the line breaks the editor writes', () => {
            forumApiService.getMessageSource.mockReturnValue(of({ title: null, text: 'Раз\r\nДва\rТри\nЧетыре' }));
            let source: string | undefined;

            spectator.service.getMessageSource(100).subscribe(text => (source = text));

            expect(forumApiService.getMessageSource).toHaveBeenCalledWith(100);
            expect(source).toBe('Раз\nДва\nТри\nЧетыре');
        });
    });

    describe('posting', () => {
        const postedDto: ForumPostedMessageDto = {
            topicId: 42,
            message: {
                id: 100,
                parentId: 99,
                author: { id: 5, name: 'Иван Иванов' },
                postedAt: '2026-01-03T00:04:05+00:00',
                html: '<p>Ответ</p>',
                editable: true,
            },
            approved: true,
        };
        const NOT_SENT = 'Не удалось отправить. Обновите страницу и попробуйте снова.';

        function refusal(errors: Readonly<Record<string, readonly string[]>>): HttpErrorResponse {
            return new HttpErrorResponse({
                status: 422,
                error: {
                    type: 'https://drevo-info.ru/problems/forum-post-refused',
                    title: 'The forum refused the post',
                    status: 422,
                    errors,
                },
            });
        }

        function replyOutcome(): ForumPostOutcome | undefined {
            let outcome: ForumPostOutcome | undefined;
            spectator.service.reply(42, 'Ответ', 99).subscribe(result => (outcome = result));
            return outcome;
        }

        it.each([
            ['no page', 'common', undefined, {}],
            ['an article', 'articles', 15, { articleId: 15 }],
            ['a news item', 'news', 16, { newsId: 16 }],
        ])('should start a topic about %s', (_case, part, partId, page) => {
            forumApiService.createTopic.mockReturnValue(of(postedDto));

            spectator.service.createTopic({ part, partId, title: 'Тема', text: 'Текст' }).subscribe();

            expect(forumApiService.createTopic).toHaveBeenCalledWith({
                section: part,
                title: 'Тема',
                text: 'Текст',
                ...page,
            });
        });

        it('should map a topic that was started', () => {
            const message = { ...postedDto.message, parentId: null };
            forumApiService.createTopic.mockReturnValue(of({ topicId: 43, message, approved: false }));
            let outcome: ForumPostOutcome | undefined;

            spectator.service
                .createTopic({ part: 'common', partId: undefined, title: 'Тема', text: 'Текст' })
                .subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'posted',
                result: {
                    topicId: 43,
                    approved: false,
                    message: {
                        id: 100,
                        parentId: undefined,
                        author: { id: 5, name: 'Иван Иванов' },
                        createdAt: new Date('2026-01-03T00:04:05Z'),
                        html: '<p>Ответ</p>',
                        editable: true,
                    },
                },
            });
        });

        it('should reply to a message and map what was posted', () => {
            forumApiService.reply.mockReturnValue(of(postedDto));

            const outcome = replyOutcome();

            expect(forumApiService.reply).toHaveBeenCalledWith(42, { text: 'Ответ', parentId: 99 });
            expect(outcome).toEqual({
                status: 'posted',
                result: {
                    topicId: 42,
                    approved: true,
                    message: {
                        id: 100,
                        parentId: 99,
                        author: { id: 5, name: 'Иван Иванов' },
                        createdAt: new Date('2026-01-03T00:04:05Z'),
                        html: '<p>Ответ</p>',
                        editable: true,
                    },
                },
            });
        });

        it('should reply to the topic itself when no message is answered', () => {
            forumApiService.reply.mockReturnValue(of(postedDto));

            spectator.service.reply(42, 'Ответ', undefined).subscribe();

            expect(forumApiService.reply).toHaveBeenCalledWith(42, { text: 'Ответ' });
        });

        it('should turn a refused post into the first message of each field', () => {
            forumApiService.reply.mockReturnValue(
                throwError(() =>
                    refusal({
                        text: ['Излишнее цитирование!', 'Второе'],
                        title: ['Заполните заголовок'],
                        articleId: ['Статья не найдена'],
                    }),
                ),
            );

            expect(replyOutcome()).toEqual({
                status: 'rejected',
                errors: { title: 'Заполните заголовок', text: 'Излишнее цитирование!', other: 'Статья не найдена' },
            });
        });

        it.each([
            ['a body outside the contract', { type: 'about:blank', title: 'Unprocessable Content', status: 422 }],
            ['no field explained', { type: 'about:blank', status: 422, errors: { text: [] } }],
            ['an answer that is no problem at all', '<html></html>'],
        ])('should still say that a post was not sent on a 422 with %s', (_case, error) => {
            forumApiService.reply.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 422, error })));

            expect(replyOutcome()).toEqual({
                status: 'rejected',
                errors: { title: undefined, text: undefined, other: NOT_SENT },
            });
        });

        it.each([
            [
                'a restricted account',
                'https://drevo-info.ru/problems/account-restricted',
                'Ваш аккаунт ограничен: писать на форуме нельзя.',
            ],
            ['a request the API does not trust', 'about:blank', NOT_SENT],
        ])('should explain a 403 of %s under the form', (_case, type, other) => {
            forumApiService.reply.mockReturnValue(
                throwError(
                    () => new HttpErrorResponse({ status: 403, error: { type, title: 'Forbidden', status: 403 } }),
                ),
            );

            expect(replyOutcome()).toEqual({
                status: 'rejected',
                errors: { title: undefined, text: undefined, other },
            });
        });

        it('should edit a message and map what it became', () => {
            forumApiService.editMessage.mockReturnValue(of(postedDto));
            let outcome: ForumPostOutcome | undefined;

            spectator.service.editMessage(100, 'Правка').subscribe(result => (outcome = result));

            expect(forumApiService.editMessage).toHaveBeenCalledWith(100, { text: 'Правка' });
            expect(outcome).toMatchObject({
                status: 'posted',
                result: { topicId: 42, approved: true, message: { id: 100, html: '<p>Ответ</p>', editable: true } },
            });
        });

        it('should say that a message may no longer be edited', () => {
            const type = 'https://drevo-info.ru/problems/forum-message-not-editable';
            forumApiService.editMessage.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 403, error: { type, status: 403 } })),
            );
            let outcome: ForumPostOutcome | undefined;

            spectator.service.editMessage(100, 'Правка').subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'rejected',
                errors: {
                    title: undefined,
                    text: undefined,
                    other: 'Это сообщение больше нельзя редактировать.',
                },
            });
        });

        it('should pass any other failure on', () => {
            const failure = new HttpErrorResponse({ status: 500 });
            forumApiService.reply.mockReturnValue(throwError(() => failure));
            let error: unknown;

            spectator.service.reply(42, 'Ответ', undefined).subscribe({ error: (err: unknown) => (error = err) });

            expect(error).toBe(failure);
        });
    });

    describe('deleteMessage', () => {
        const remove = (): { readonly deleted: boolean; readonly error: unknown } => {
            let deleted = false;
            let error: unknown;
            spectator.service
                .deleteMessage(100)
                .subscribe({ next: () => (deleted = true), error: (err: unknown) => (error = err) });
            return { deleted, error };
        };

        it('should delete the message', () => {
            forumApiService.deleteMessage.mockReturnValue(of(undefined));

            expect(remove()).toEqual({ deleted: true, error: undefined });
            expect(forumApiService.deleteMessage).toHaveBeenCalledWith(100);
        });

        it('should take a message that is gone already for deleted', () => {
            forumApiService.deleteMessage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

            expect(remove()).toEqual({ deleted: true, error: undefined });
        });

        it('should pass any other failure on', () => {
            const failure = new HttpErrorResponse({ status: 403 });
            forumApiService.deleteMessage.mockReturnValue(throwError(() => failure));

            expect(remove()).toEqual({ deleted: false, error: failure });
        });
    });
});
