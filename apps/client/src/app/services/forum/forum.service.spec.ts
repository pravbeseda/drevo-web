import { ForumApiService } from './forum-api.service';
import { ForumService } from './forum.service';
import { AuthService } from '../auth/auth.service';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import {
    ForumCreatedTopic,
    ForumMessageDto,
    ForumMessageV1Dto,
    ForumPostedMessage,
    ForumPostedMessageDto,
    ForumPostOutcome,
    ForumSectionsResponseDto,
    ForumTopic,
    ForumTopicDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
    User,
} from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

const READER_ID = 5;

describe('ForumService', () => {
    let spectator: SpectatorService<ForumService>;
    let forumApiService: jest.Mocked<ForumApiService>;
    let user: BehaviorSubject<User | undefined>;

    const createService = createServiceFactory({
        service: ForumService,
        mocks: [ForumApiService],
        providers: [{ provide: AuthService, useFactory: () => ({ user$: user.asObservable() }) }],
    });

    beforeEach(() => {
        user = new BehaviorSubject<User | undefined>(createMockUser({ id: READER_ID, login: 'ivan' }));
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
            forumApiService.markRead.mockReturnValue(of({ unreadCount: 0 }));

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

    describe('posting', () => {
        const postedDto: ForumMessageV1Dto = {
            id: 100,
            parentId: 99,
            author: { name: 'Иван Иванов', login: 'ivan' },
            createdAt: '2026-01-03T03:04:05+03:00',
            html: '<p>Ответ</p>',
        };

        function validationFailure(body: unknown): HttpErrorResponse {
            return new HttpErrorResponse({ status: 400, error: body });
        }

        it('should start a topic, leaving out a partId there is none of, and map what was posted', () => {
            forumApiService.createTopic.mockReturnValue(of({ topicId: 43, message: postedDto, approved: true }));
            let outcome: ForumPostOutcome<ForumCreatedTopic> | undefined;

            spectator.service
                .createTopic({ part: 'common', partId: undefined, title: 'Тема', text: 'Текст' })
                .subscribe(result => (outcome = result));

            expect(forumApiService.createTopic).toHaveBeenCalledWith({ part: 'common', title: 'Тема', text: 'Текст' });
            expect(outcome).toEqual({
                status: 'posted',
                result: {
                    topicId: 43,
                    approved: true,
                    message: {
                        id: 100,
                        parentId: 99,
                        author: { id: READER_ID, name: 'Иван Иванов' },
                        createdAt: new Date('2026-01-03T03:04:05+03:00'),
                        html: '<p>Ответ</p>',
                    },
                },
            });
        });

        it('should send the partId of a topic bound to an article', () => {
            forumApiService.createTopic.mockReturnValue(of({ topicId: 43, message: postedDto, approved: false }));

            spectator.service.createTopic({ part: 'articles', partId: 15, title: 'Тема', text: 'Текст' }).subscribe();

            expect(forumApiService.createTopic).toHaveBeenCalledWith({
                part: 'articles',
                partId: 15,
                title: 'Тема',
                text: 'Текст',
            });
        });

        it('should reply to a message and map what was posted', () => {
            forumApiService.reply.mockReturnValue(of({ message: postedDto, approved: false }));
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, 'Ответ', 99).subscribe(result => (outcome = result));

            expect(forumApiService.reply).toHaveBeenCalledWith(42, { text: 'Ответ', parentId: 99 });
            expect(outcome).toEqual(expect.objectContaining({ status: 'posted' }));
            expect(outcome?.status === 'posted' && outcome.result.approved).toBe(false);
        });

        it('should give what was posted the id of the reader, whom the answer names by login alone', () => {
            forumApiService.reply.mockReturnValue(of({ message: postedDto, approved: true }));
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, 'Ответ', 99).subscribe(result => (outcome = result));

            expect(outcome?.status === 'posted' && outcome.result.message.author).toEqual({
                id: READER_ID,
                name: 'Иван Иванов',
            });
        });

        it('should not take what was posted for the message of an account signed in since', () => {
            const answer = new Subject<ForumPostedMessageDto>();
            forumApiService.reply.mockReturnValue(answer);
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;
            spectator.service.reply(42, 'Ответ', 99).subscribe(result => (outcome = result));

            user.next(createMockUser({ id: 6, login: 'petrov' }));
            answer.next({ message: postedDto, approved: true });

            expect(outcome?.status === 'posted' && outcome.result.message.author).toEqual({
                id: undefined,
                name: 'Иван Иванов',
            });
        });

        it("should map the topic's id, v1's word for a reply to the topic itself, to undefined", () => {
            forumApiService.reply.mockReturnValue(of({ message: { ...postedDto, parentId: 42 }, approved: true }));
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, 'Ответ', undefined).subscribe(result => (outcome = result));

            expect(outcome?.status === 'posted' && outcome.result.message).toEqual(
                expect.objectContaining({ id: 100, parentId: undefined }),
            );
        });

        it('should map the wire zero of the first message and its missing date to undefined', () => {
            const message = { ...postedDto, parentId: 0, createdAt: null };
            forumApiService.createTopic.mockReturnValue(of({ topicId: 43, message, approved: true }));
            let outcome: ForumPostOutcome<ForumCreatedTopic> | undefined;

            spectator.service
                .createTopic({ part: 'common', partId: undefined, title: 'Тема', text: 'Текст' })
                .subscribe(result => (outcome = result));

            expect(outcome?.status === 'posted' && outcome.result.message).toEqual({
                id: 100,
                parentId: undefined,
                author: { id: READER_ID, name: 'Иван Иванов' },
                createdAt: undefined,
                html: '<p>Ответ</p>',
            });
        });

        it('should reply to the topic itself when no message is answered', () => {
            forumApiService.reply.mockReturnValue(of({ message: postedDto, approved: true }));

            spectator.service.reply(42, 'Ответ', undefined).subscribe();

            expect(forumApiService.reply).toHaveBeenCalledWith(42, { text: 'Ответ' });
        });

        it('should turn a validation failure into the first message of each field', () => {
            forumApiService.reply.mockReturnValue(
                throwError(() =>
                    validationFailure({
                        success: false,
                        error: 'Излишнее цитирование!',
                        errorCode: 'VALIDATION_ERROR',
                        data: {
                            errors: {
                                text: ['Излишнее цитирование!', 'Второе'],
                                title: ['Заполните заголовок'],
                                f_author: ['Неизвестный автор'],
                            },
                        },
                    }),
                ),
            );
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, '> цитата', 99).subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'rejected',
                errors: { title: 'Заполните заголовок', text: 'Излишнее цитирование!', other: 'Неизвестный автор' },
            });
        });

        it('should report a refused request the fields do not explain through its message', () => {
            forumApiService.createTopic.mockReturnValue(
                throwError(() =>
                    validationFailure({ success: false, error: 'Unknown forum section', errorCode: 'INVALID_PART' }),
                ),
            );
            let outcome: ForumPostOutcome<ForumCreatedTopic> | undefined;

            spectator.service
                .createTopic({ part: 'nope', partId: undefined, title: 'Тема', text: 'Текст' })
                .subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'rejected',
                errors: { title: undefined, text: undefined, other: 'Unknown forum section' },
            });
        });

        it('should explain a refusal of a restricted account under the form', () => {
            forumApiService.reply.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 403, error: { errorCode: 'FORBIDDEN' } })),
            );
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, 'Ответ', undefined).subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'rejected',
                errors: { title: undefined, text: undefined, other: 'Ваш аккаунт ограничен: писать на форуме нельзя.' },
            });
        });

        it('should not take a 403 of another cause for a restricted account', () => {
            forumApiService.reply.mockReturnValue(
                throwError(
                    () => new HttpErrorResponse({ status: 403, error: { errorCode: 'CSRF_VALIDATION_FAILED' } }),
                ),
            );
            let outcome: ForumPostOutcome<ForumPostedMessage> | undefined;

            spectator.service.reply(42, 'Ответ', undefined).subscribe(result => (outcome = result));

            expect(outcome).toEqual({
                status: 'rejected',
                errors: {
                    title: undefined,
                    text: undefined,
                    other: 'Не удалось отправить. Обновите страницу и попробуйте снова.',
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
});
