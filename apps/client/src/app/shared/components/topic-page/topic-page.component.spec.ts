import { AuthService } from '../../../services/auth/auth.service';
import { ForumService } from '../../../services/forum/forum.service';
import { mockForumDraftProvider } from '../../../services/forum/forum-draft.testing';
import { ForumMessageRemovalService } from '../../../services/forum/forum-message-removal.service';
import { ForumReadService } from '../../../services/forum/forum-read.service';
import { mockForumReadProvider } from '../../../services/forum/forum-read.testing';
import { createRouteSnapshot } from '../../testing/route-testing.helper';
import { ForumTopicResolveResult } from '../../services/forum-topic-page/forum-topic-page-data.service';
import { TopicListPagesService } from '../../services/topic-list-pages/topic-list-pages.service';
import { ForumComposerComponent } from '../forum-composer/forum-composer.component';
import { MessageCardComponent } from '../message-card/message-card.component';
import { TopicPageComponent } from './topic-page.component';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, UrlSegment, provideRouter } from '@angular/router';
import { NotificationService } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ForumMessage, ForumTopic, ForumTopicPage, User } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

const topic: ForumTopic = {
    id: 42,
    title: 'Тема о святых',
    lastPostAt: undefined,
    pinned: false,
    author: 'Иванов И.И.',
    lastAuthor: undefined,
    lastExcerpt: undefined,
    lastAuthorId: undefined,
    article: undefined,
    section: { id: 'common', name: 'Общие темы' },
    unreadCount: 0,
    firstUnreadId: undefined,
};

/** The visible height of the feed, and a message taller than it. */
const FEED_HEIGHT = 600;
const LONG_MESSAGE_HEIGHT = 1000;

function createMessage(id: number, overrides: Partial<ForumMessage> = {}): ForumMessage {
    return {
        id,
        parentId: undefined,
        author: { id: undefined, name: `Автор ${id}` },
        createdAt: new Date('2025-03-15T10:00:00Z'),
        html: `<p>Сообщение ${id}</p>`,
        editable: false,
        ...overrides,
    };
}

function createTopicPage(
    messages: readonly ForumMessage[],
    page: number,
    totalPages: number,
    firstUnreadId?: number,
): ForumTopicPage {
    return {
        topic: { ...topic, firstUnreadId },
        messages: { items: messages, total: totalPages, page, pageSize: 1, totalPages },
    };
}

describe('TopicPageComponent', () => {
    let spectator: Spectator<TopicPageComponent>;
    let forumService: { getTopic: jest.Mock; reply: jest.Mock; deleteMessage: jest.Mock };
    let routeData: BehaviorSubject<{ topic: ForumTopicResolveResult }>;
    let user: BehaviorSubject<User | undefined>;
    let scrolled: Element[];
    let scrollBlocks: (ScrollLogicalPosition | undefined)[];
    let originalScrollIntoView: typeof Element.prototype.scrollIntoView;

    const createComponent = createComponentFactory({
        component: TopicPageComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockForumDraftProvider(),
            mockForumReadProvider(),
            mockProvider(TopicListPagesService),
            mockProvider(ConfirmationService),
            mockProvider(NotificationService),
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        forumService = { getTopic: jest.fn(), reply: jest.fn(), deleteMessage: jest.fn() };
        user = new BehaviorSubject<User | undefined>(undefined);
        scrolled = [];
        originalScrollIntoView = Element.prototype.scrollIntoView;
        scrollBlocks = [];
        Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions): void {
            scrolled.push(this);
            scrollBlocks.push(typeof options === 'object' ? options.block : undefined);
        };
        // jsdom lays nothing out, so the feed is given a height to compare a message with.
        jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(FEED_HEIGHT);
    });

    afterEach(() => {
        Element.prototype.scrollIntoView = originalScrollIntoView;
        jest.restoreAllMocks();
    });

    const render = (
        result: ForumTopicResolveResult,
        params: Record<string, string> = { id: '42' },
        segments?: UrlSegment[],
    ): void => {
        routeData = new BehaviorSubject({ topic: result });
        spectator = createComponent({
            providers: [
                { provide: ForumService, useValue: forumService },
                { provide: AuthService, useValue: { user$: user.asObservable() } },
                {
                    provide: ActivatedRoute,
                    useValue: { data: routeData.asObservable(), snapshot: createRouteSnapshot(params, segments) },
                },
            ],
        });
        spectator.detectChanges();
    };

    /** A second navigation into the same route config, which reuses the component. */
    const resolveAgain = (result: ForumTopicResolveResult): void => {
        routeData.next({ topic: result });
        spectator.detectChanges();
    };

    const cardIds = (): (string | null)[] =>
        spectator.queryAll('app-message-card').map(element => element.getAttribute('data-testid'));

    /** The reader scrolled one end of the feed into view. */
    const reach = (end: 'previous' | 'next'): void => {
        spectator.triggerEventHandler(`[data-testid="topic-load-${end}"]`, 'uiInView', undefined);
        spectator.detectChanges();
    };

    const retry = (end: 'previous' | 'next'): void => {
        spectator.click(`[data-testid="topic-retry-${end}"]`);
        spectator.detectChanges();
    };

    it('leaves the title to the app header and opens straight on the feed', () => {
        render(createTopicPage([createMessage(1)], 1, 1));

        expect(spectator.query('header')).toBeNull();
        expect(spectator.query('[data-testid="topic-page-title"]')).toBeNull();
    });

    describe('the messages', () => {
        it('renders one card per message of the served page', () => {
            render(createTopicPage([createMessage(1), createMessage(2)], 1, 1));

            expect(cardIds()).toEqual(['message-1', 'message-2']);
        });

        it('joins consecutive messages of one author into a series', () => {
            const author = { id: 11, name: 'Андрей Петров' };
            render(
                createTopicPage(
                    [
                        createMessage(1, { author, createdAt: new Date(2025, 2, 15, 10, 0) }),
                        createMessage(2, { author, createdAt: new Date(2025, 2, 15, 10, 1) }),
                    ],
                    1,
                    1,
                ),
            );

            expect(spectator.query('[data-testid="message-1"]')).not.toHaveClass('message-card--series-end');
            expect(spectator.query('[data-testid="message-2"]')).toHaveClass('message-card--series-end');
        });

        it('quotes the answered message when it is loaded', () => {
            render(createTopicPage([createMessage(1), createMessage(2, { parentId: 1 })], 1, 1));

            expect(
                spectator.query('[data-testid="message-2"] [data-testid="message-quote-author"]'),
            ).toHaveExactTrimmedText('Автор 1');
        });

        it('quotes nothing for a message that answers no other', () => {
            render(createTopicPage([createMessage(1), createMessage(2)], 1, 1));

            expect(spectator.query('[data-testid="message-2"] [data-testid="message-reply-to"]')).toBeNull();
        });

        it("sets the reader's own messages apart once the reader is known", () => {
            render(createTopicPage([createMessage(1, { author: { id: 5, name: 'Автор 1' } }), createMessage(2)], 1, 1));
            expect(spectator.query('[data-testid="message-1"]')).not.toHaveClass('message-card--own');

            user.next(createMockUser({ id: 5 }));
            spectator.detectChanges();

            expect(spectator.query('[data-testid="message-1"]')).toHaveClass('message-card--own');
            expect(spectator.query('[data-testid="message-2"]')).not.toHaveClass('message-card--own');
        });
    });

    describe('the anchor', () => {
        it('anchors on the message the address names', () => {
            render(createTopicPage([createMessage(1), createMessage(7)], 1, 1), { id: '42', messageId: '7' });

            expect(spectator.component.anchorId()).toBe(7);
        });

        it('scrolls to the anchored card', () => {
            render(createTopicPage([createMessage(1), createMessage(7)], 1, 1), { id: '42', messageId: '7' });

            expect(scrolled.map(element => element.getAttribute('data-testid'))).toEqual(['message-7']);
        });

        it('highlights the anchored card and nothing else', () => {
            render(createTopicPage([createMessage(1), createMessage(7)], 1, 1), { id: '42', messageId: '7' });

            expect(spectator.query('[data-testid="message-7"]')).toHaveClass('message-card--anchored');
            expect(spectator.query('[data-testid="message-1"]')).not.toHaveClass('message-card--anchored');
        });
    });

    describe('the opening position', () => {
        const scrolledIds = (): (string | null)[] => scrolled.map(element => element.getAttribute('data-testid'));

        it('opens on the end of the messages when the address names none', () => {
            render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

            expect(spectator.component.anchorId()).toBeUndefined();
            expect(scrolledIds()).toEqual(['topic-messages']);
            expect(scrollBlocks).toEqual(['end']);
        });

        it('opens on the start of a last message taller than the feed', () => {
            jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
                return this.id === 'message-2' ? LONG_MESSAGE_HEIGHT : 0;
            });

            render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

            expect(scrolledIds()).toEqual(['message-2']);
            expect(scrollBlocks).toEqual(['start']);
        });

        /**
         * At the end of a page with more below, the next end of the feed would
         * be on screen and load at once, leaving the reader nowhere in particular.
         * The top is scrolled to rather than assumed: a reused feed still holds
         * the previous topic's position.
         */
        it('opens at the top of a page that is not the last one', () => {
            render(createTopicPage([createMessage(1)], 1, 2));

            expect(scrolledIds()).toEqual(['topic-messages']);
            expect(scrollBlocks).toEqual(['start']);
        });

        /**
         * Cards change height after the opening scroll — a picture without
         * declared dimensions arrives later — so the feed keeps its opening
         * position until the reader takes over.
         */
        describe('while the cards settle', () => {
            const originalResizeObserver = globalThis.ResizeObserver;
            let resizeObservers: { notify: () => void; observed: Element[]; disconnected: boolean }[];

            /** Every observer of the messages, the composer's editor keeping its own. */
            const messageObservers = (): typeof resizeObservers =>
                resizeObservers.filter(observer =>
                    observer.observed.includes(spectator.query('[data-testid="topic-messages"]') as Element),
                );

            /** The cards changed height. */
            const resize = (): void => {
                scrolled = [];
                scrollBlocks = [];
                messageObservers()
                    .filter(observer => !observer.disconnected)
                    .forEach(observer => observer.notify());
            };

            beforeEach(() => {
                resizeObservers = [];
                globalThis.ResizeObserver = class {
                    private readonly record: (typeof resizeObservers)[number];

                    constructor(callback: ResizeObserverCallback) {
                        this.record = { notify: () => callback([], this), observed: [], disconnected: false };
                        resizeObservers.push(this.record);
                    }

                    observe(target: Element): void {
                        this.record.observed.push(target);
                    }

                    unobserve(): void {
                        // Nothing is unobserved one by one.
                    }

                    disconnect(): void {
                        this.record.disconnected = true;
                    }
                };
            });

            afterEach(() => {
                globalThis.ResizeObserver = originalResizeObserver;
            });

            it('watches the messages', () => {
                render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

                expect(messageObservers()).toHaveLength(1);
            });

            it('returns to the end of the messages', () => {
                render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

                resize();

                expect(scrolledIds()).toEqual(['topic-messages']);
                expect(scrollBlocks).toEqual(['end']);
            });

            it('returns to the anchored message', () => {
                render(createTopicPage([createMessage(1), createMessage(7)], 1, 1), { id: '42', messageId: '7' });

                resize();

                expect(scrolledIds()).toEqual(['message-7']);
                expect(scrollBlocks).toEqual(['start']);
            });

            /** The feed was scrolled to a position it did not set itself. */
            const scrollFeedTo = (top: number): void => {
                const feed = spectator.query('[data-testid="topic-feed"]') as HTMLElement;
                jest.spyOn(feed, 'scrollTop', 'get').mockReturnValue(top);
                spectator.dispatchFakeEvent(feed, 'scroll');
            };

            it('leaves the feed to the reader once it is scrolled elsewhere', () => {
                render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

                scrollFeedTo(500);
                resize();

                expect(scrolled).toEqual([]);
            });

            it('keeps holding through the scroll it caused itself', () => {
                render(createTopicPage([createMessage(1), createMessage(2)], 2, 2));

                scrollFeedTo(0);
                resize();

                expect(scrolledIds()).toEqual(['topic-messages']);
            });

            it('leaves the feed to the message the reader posted', () => {
                render(createTopicPage([createMessage(1), createMessage(7)], 1, 1), { id: '42', messageId: '7' });

                spectator.triggerEventHandler(ForumComposerComponent, 'posted', createMessage(100));
                spectator.detectChanges();
                resize();

                expect(scrolled).toEqual([]);
            });

            it('holds only the position of the topic opened last', () => {
                render(createTopicPage([createMessage(1)], 1, 1));
                resolveAgain(createTopicPage([createMessage(2), createMessage(3)], 1, 1));

                resize();

                expect(scrolledIds()).toEqual(['topic-messages']);
            });

            it('stops watching with the feed', () => {
                render(createTopicPage([createMessage(1)], 1, 1));
                const [observer] = messageObservers();

                spectator.fixture.destroy();

                expect(observer.disconnected).toBe(true);
            });
        });
    });

    describe('loading more', () => {
        it('watches both ends of the feed when the served page is in the middle', () => {
            render(createTopicPage([createMessage(3)], 2, 3));

            expect(spectator.query('[data-testid="topic-load-previous"]')).toBeTruthy();
            expect(spectator.query('[data-testid="topic-load-next"]')).toBeTruthy();
        });

        it('watches neither end when the whole topic fits on the served page', () => {
            render(createTopicPage([createMessage(1)], 1, 1));

            expect(spectator.query('[data-testid="topic-load-previous"]')).toBeNull();
            expect(spectator.query('[data-testid="topic-load-next"]')).toBeNull();
        });

        it('prepends the previous page above the served one', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(2)], 1, 3)));

            reach('previous');

            expect(forumService.getTopic).toHaveBeenCalledWith(42, 1);
            expect(cardIds()).toEqual(['message-2', 'message-3']);
            expect(spectator.query('[data-testid="topic-load-previous"]')).toBeNull();
        });

        it('appends the next page below the served one', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(4)], 3, 3)));

            reach('next');

            expect(forumService.getTopic).toHaveBeenCalledWith(42, 3);
            expect(cardIds()).toEqual(['message-3', 'message-4']);
            expect(spectator.query('[data-testid="topic-load-next"]')).toBeNull();
        });

        /**
         * The two directions are independent requests, so one in flight must
         * not be torn down by a click on the other.
         */
        it('lets the two directions run side by side', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            const previous = new Subject<ForumTopicPage>();
            const next = new Subject<ForumTopicPage>();
            forumService.getTopic.mockReturnValueOnce(previous).mockReturnValueOnce(next);

            reach('previous');
            reach('next');
            previous.next(createTopicPage([createMessage(2)], 1, 3));
            next.next(createTopicPage([createMessage(4)], 3, 3));
            spectator.detectChanges();

            expect(cardIds()).toEqual(['message-2', 'message-3', 'message-4']);
        });

        it('never rewrites the address, so the resolver does not re-run', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            const router = spectator.inject(Router);
            const navigate = jest.spyOn(router, 'navigate');
            const navigateByUrl = jest.spyOn(router, 'navigateByUrl');
            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(4)], 3, 3)));

            reach('next');

            expect(navigate).not.toHaveBeenCalled();
            expect(navigateByUrl).not.toHaveBeenCalled();
        });

        /**
         * `/forum/topic/:id` renders the same component for every topic, so
         * moving to another one reuses it. A load-more still in flight for the
         * topic the reader left must not land in the one they arrived at.
         */
        it('drops a load-more that a new topic resolved past', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            const inFlight = new Subject<ForumTopicPage>();
            forumService.getTopic.mockReturnValue(inFlight);

            reach('next');
            resolveAgain(createTopicPage([createMessage(9)], 2, 3));
            inFlight.next(createTopicPage([createMessage(4)], 3, 3));
            spectator.detectChanges();

            expect(cardIds()).toEqual(['message-9']);
        });

        it('offers to load more again after a topic change interrupted one', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValue(new Subject<ForumTopicPage>());

            reach('next');
            resolveAgain(createTopicPage([createMessage(9)], 2, 3));
            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(10)], 3, 3)));
            reach('next');

            expect(cardIds()).toEqual(['message-9', 'message-10']);
        });

        it('shows a spinner in place of the end it is loading', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValue(new Subject<ForumTopicPage>());

            reach('previous');

            expect(spectator.query('[data-testid="topic-loading-previous"]')).toBeTruthy();
            expect(spectator.query('[data-testid="topic-load-previous"]')).toBeNull();
        });

        /**
         * The end is still on screen after a failure, so retrying on sight
         * would hammer a failing backend in a loop.
         */
        it('keeps the messages it has and offers a retry instead of retrying on its own', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValue(throwError(() => new Error('Network error')));

            reach('next');

            expect(cardIds()).toEqual(['message-3']);
            expect(spectator.query('[data-testid="topic-load-next"]')).toBeNull();
            expect(spectator.query('[data-testid="topic-retry-next"]')).toBeTruthy();
        });

        it('loads the page again on retry', () => {
            render(createTopicPage([createMessage(3)], 2, 3));
            forumService.getTopic.mockReturnValueOnce(throwError(() => new Error('Network error')));
            reach('next');
            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(4)], 3, 3)));

            retry('next');

            expect(cardIds()).toEqual(['message-3', 'message-4']);
        });
    });

    describe('replying', () => {
        const composer = (): ForumComposerComponent | null => spectator.query(ForumComposerComponent);

        /** The composer handed on a message the server approved. */
        const post = (message: ForumMessage): void => {
            spectator.triggerEventHandler(ForumComposerComponent, 'posted', message);
            spectator.detectChanges();
        };

        it('offers the reply form below the messages of the topic', () => {
            render(createTopicPage([createMessage(1)], 1, 1));

            expect(composer()?.topicId()).toBe(42);
        });

        it('answers the message whose reply action was chosen', () => {
            render(createTopicPage([createMessage(1), createMessage(2)], 1, 1));

            const secondCard = spectator.debugElement.queryAll(By.directive(MessageCardComponent))[1];
            spectator.triggerEventHandler(secondCard, 'reply', undefined);

            expect(composer()?.replyTarget()?.id).toBe(2);
        });

        it('quotes the message whose quote action was chosen', () => {
            render(createTopicPage([createMessage(1)], 1, 1));

            spectator.triggerEventHandler(MessageCardComponent, 'quote', undefined);

            expect(composer()?.replyTarget()?.id).toBe(1);
            expect(composer()?.draft()).toContain('> Сообщение 1');
        });

        it('appends the new message and scrolls to it when the feed already reaches the end', () => {
            render(createTopicPage([createMessage(1)], 1, 1));
            scrolled = [];

            post(createMessage(100));

            expect(cardIds()).toEqual(['message-1', 'message-100']);
            expect(scrolled.map(element => element.id)).toEqual(['message-100']);
        });

        it('shows once a message that a topic opened again meanwhile already holds', () => {
            render(createTopicPage([createMessage(1), createMessage(100)], 1, 1));

            post(createMessage(100));

            expect(cardIds()).toEqual(['message-1', 'message-100']);
        });

        it('opens the topic on the new message when pages below are not loaded, rather than leave a gap', () => {
            const segments = ['forum', 'topic', '42'].map(path => new UrlSegment(path, {}));
            render(createTopicPage([createMessage(3)], 2, 3), { id: '42' }, segments);
            const navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);

            post(createMessage(100));

            expect(navigate).toHaveBeenCalledWith(['/', 'forum', 'topic', '42', 100]);
            expect(cardIds()).toEqual(['message-3']);
        });
    });

    describe('editing', () => {
        const OWN_ID = 7;
        const own = (id: number, overrides: Partial<ForumMessage> = {}): ForumMessage =>
            createMessage(id, { author: { id: OWN_ID, name: 'Я' }, editable: true, ...overrides });
        const offered = (): number | undefined => spectator.query(ForumComposerComponent)?.lastOwnMessage()?.id;
        const edit = (message: ForumMessage, approved = true): void => {
            spectator.triggerEventHandler(ForumComposerComponent, 'edited', { topicId: 42, message, approved });
            spectator.detectChanges();
        };

        beforeEach(() => user.next(createMockUser({ id: OWN_ID })));

        it('offers the last message of the reader, whoever wrote after it', () => {
            render(createTopicPage([own(1), own(2), createMessage(3, { editable: true })], 1, 1));

            expect(offered()).toBe(2);
        });

        it('offers nothing when the last message of the reader may not be edited', () => {
            render(createTopicPage([own(1), own(2, { editable: false })], 1, 1));

            expect(offered()).toBeUndefined();
        });

        it('offers nothing while later messages are not loaded, among which may be a later one of the reader', () => {
            render(createTopicPage([own(1)], 1, 2));

            expect(offered()).toBeUndefined();
        });

        it('offers the message the reader has just posted', () => {
            render(createTopicPage([own(1)], 1, 1));

            spectator.triggerEventHandler(ForumComposerComponent, 'posted', own(100));
            spectator.detectChanges();

            expect(offered()).toBe(100);
        });

        it('edits the message whose edit was chosen, whoever wrote it', () => {
            render(createTopicPage([createMessage(1, { editable: true }), own(2)], 1, 1));
            const composer = spectator.query(ForumComposerComponent) as ForumComposerComponent;
            const editMessage = jest.spyOn(composer, 'editMessage').mockReturnValue(undefined);

            spectator.triggerEventHandler(MessageCardComponent, 'edit', undefined);

            expect(editMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
        });

        it('shows the edited text in the place of the message', () => {
            render(createTopicPage([createMessage(1), own(2), createMessage(3)], 1, 1));

            edit(own(2, { html: '<p>Правка</p>' }));

            expect(cardIds()).toEqual(['message-1', 'message-2', 'message-3']);
            expect(spectator.query('[data-testid="message-2"]')).toHaveText('Правка');
        });

        it('takes a message that waits for a moderator out of the feed', () => {
            render(createTopicPage([createMessage(1), own(2), createMessage(3)], 1, 1));

            edit(own(2), false);

            expect(cardIds()).toEqual(['message-1', 'message-3']);
        });

        it('leaves the feed alone when the edit was made in another topic', () => {
            render(createTopicPage([createMessage(1)], 1, 1));

            edit(own(200));

            expect(cardIds()).toEqual(['message-1']);
        });
    });

    describe('deleting', () => {
        const MODERATOR = createMockUser({
            role: 'moder',
            permissions: { canEdit: true, canModerate: true, canAdmin: false },
        });
        const segments = (...path: string[]): UrlSegment[] => path.map(segment => new UrlSegment(segment, {}));
        /** The moderator chose «Удалить» on a card. */
        const remove = (id: number): void => {
            spectator.triggerEventHandler(`[data-testid="message-${id}"]`, 'delete', undefined);
            spectator.detectChanges();
        };
        const dialogTitle = (): string | undefined =>
            spectator.inject(ConfirmationService).open.mock.lastCall?.[0].title;
        const spyOnNavigate = (): jest.SpyInstance =>
            jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);

        const open = (page: ForumTopicPage, path = segments('forum', 'common', 'topic', '42')): void => {
            render(page, { id: '42' }, path);
            spectator.inject(ConfirmationService).open.mockReturnValue(of('confirm'));
        };

        beforeEach(() => forumService.deleteMessage.mockReturnValue(of(undefined)));

        it('is offered to a moderator only', () => {
            open(createTopicPage([createMessage(1)], 1, 1));
            const offered = (): boolean | undefined => spectator.query(MessageCardComponent)?.canModerate();
            expect(offered()).toBe(false);

            user.next(MODERATOR);
            spectator.detectChanges();

            expect(offered()).toBe(true);
        });

        it('takes the message out of the feed', () => {
            open(createTopicPage([createMessage(1), createMessage(2), createMessage(3)], 1, 1));

            remove(2);

            expect(forumService.deleteMessage).toHaveBeenCalledWith(2);
            expect(dialogTitle()).toBe('Удалить сообщение?');
            expect(cardIds()).toEqual(['message-1', 'message-3']);
        });

        it('leaves the feed alone when the moderator thinks better of it', () => {
            open(createTopicPage([createMessage(1), createMessage(2)], 1, 1));
            spectator.inject(ConfirmationService).open.mockReturnValue(of('cancel'));

            remove(2);

            expect(forumService.deleteMessage).not.toHaveBeenCalled();
            expect(cardIds()).toEqual(['message-1', 'message-2']);
        });

        it('makes the answers to it answers to the topic, as the server does', () => {
            open(createTopicPage([createMessage(1), createMessage(2), createMessage(3, { parentId: 2 })], 1, 1));

            remove(2);

            expect(spectator.query('[data-testid="message-3"] [data-testid="message-reply-to"]')).toBeNull();
        });

        it('tells the composer, which may hold a reply to it', () => {
            open(createTopicPage([createMessage(1), createMessage(2)], 1, 1));
            const composer = spectator.query(ForumComposerComponent) as ForumComposerComponent;
            composer.replyTo(createMessage(2));

            remove(2);

            expect(composer.replyTarget()).toBeUndefined();
        });

        it('misses no message that moved up from a page not loaded yet', () => {
            open(createTopicPage([createMessage(1), createMessage(2), createMessage(3)], 1, 2));
            remove(2);
            remove(3);

            forumService.getTopic.mockReturnValue(
                of(createTopicPage([createMessage(1), createMessage(4), createMessage(5)], 1, 2)),
            );
            reach('next');
            expect(forumService.getTopic).toHaveBeenLastCalledWith(42, 1);
            expect(cardIds()).toEqual(['message-1', 'message-4', 'message-5']);

            forumService.getTopic.mockReturnValue(of(createTopicPage([createMessage(6)], 2, 2)));
            reach('next');
            expect(forumService.getTopic).toHaveBeenLastCalledWith(42, 2);
            expect(cardIds()).toEqual(['message-1', 'message-4', 'message-5', 'message-6']);
        });

        it('asks again for the next page still on its way, which the deletion has shifted', () => {
            const shifted = new Subject<ForumTopicPage>();
            open(createTopicPage([createMessage(1), createMessage(2), createMessage(3)], 1, 3));
            forumService.getTopic.mockReturnValueOnce(shifted);
            reach('next');
            expect(forumService.getTopic).toHaveBeenLastCalledWith(42, 2);

            forumService.getTopic.mockReturnValue(
                of(createTopicPage([createMessage(1), createMessage(3), createMessage(4)], 1, 3)),
            );
            remove(2);
            shifted.next(createTopicPage([createMessage(5), createMessage(6), createMessage(7)], 2, 3));
            spectator.detectChanges();

            expect(forumService.getTopic).toHaveBeenLastCalledWith(42, 1);
            expect(cardIds()).toEqual(['message-1', 'message-3', 'message-4']);
        });

        it('repeats and misses nothing around the loaded pages when the message was above them', () => {
            open(createTopicPage([createMessage(4), createMessage(5), createMessage(6)], 2, 3));
            spectator.inject(ForumMessageRemovalService).delete({ topicId: 42, messageId: 2, opensTopic: false });

            forumService.getTopic.mockReturnValue(
                of(createTopicPage([createMessage(5), createMessage(6), createMessage(7)], 2, 3)),
            );
            reach('next');
            expect(forumService.getTopic).toHaveBeenLastCalledWith(42, 2);

            forumService.getTopic.mockReturnValue(
                of(createTopicPage([createMessage(1), createMessage(3), createMessage(4)], 1, 3)),
            );
            reach('previous');
            expect(cardIds()).toEqual([1, 3, 4, 5, 6, 7].map(id => `message-${id}`));
        });

        it.each([
            ['the section', ['forum', 'common', 'topic', '42'], ['/', 'forum', 'common']],
            ['the article', ['articles', '7', 'forum', 'topic', '42'], ['/', 'articles', '7', 'forum']],
        ])('returns to the list of %s after its first message took the topic with it', (_list, path, list) => {
            open(createTopicPage([createMessage(1), createMessage(2)], 1, 1), segments(...path));
            const navigate = spyOnNavigate();

            remove(1);

            expect(dialogTitle()).toBe('Удалить всю тему?');
            expect(navigate).toHaveBeenCalledWith(list);
        });

        it('takes the first loaded message for an ordinary one while there are earlier ones', () => {
            open(createTopicPage([createMessage(31), createMessage(32)], 2, 2));
            const navigate = spyOnNavigate();

            remove(31);

            expect(dialogTitle()).toBe('Удалить сообщение?');
            expect(navigate).not.toHaveBeenCalled();
            expect(cardIds()).toEqual(['message-32']);
        });

        /** Asked for by a page of the same topic, closed and opened again before the server answered. */
        it('follows a deletion it did not ask for itself', () => {
            open(createTopicPage([createMessage(1), createMessage(2)], 1, 1));
            const composer = spectator.query(ForumComposerComponent) as ForumComposerComponent;
            composer.replyTo(createMessage(2));

            spectator.inject(ForumMessageRemovalService).delete({ topicId: 42, messageId: 2, opensTopic: false });
            spectator.detectChanges();

            expect(cardIds()).toEqual(['message-1']);
            expect(composer.replyTarget()).toBeUndefined();
        });

        describe('after the moderator has moved on', () => {
            let deleted: Subject<void>;
            let navigate: jest.SpyInstance;

            beforeEach(() => {
                deleted = new Subject();
                forumService.deleteMessage.mockReturnValue(deleted);
                open(createTopicPage([createMessage(1)], 1, 1));
                navigate = spyOnNavigate();
                remove(1);
            });

            it('keeps them in the topic they opened meanwhile', () => {
                const other = createTopicPage([createMessage(9)], 1, 1);
                resolveAgain({ ...other, topic: { ...topic, id: 43 } });

                deleted.next();

                expect(navigate).not.toHaveBeenCalled();
            });

            it('goes through, and leaves them where they are, when the topic was closed', () => {
                spectator.fixture.destroy();

                expect(deleted.observed).toBe(true);
                deleted.next();

                expect(navigate).not.toHaveBeenCalled();
            });
        });
    });

    describe('the failure arms', () => {
        it('shows the not-found error for a topic that does not exist', () => {
            render('not-found');

            const error = spectator.query('[data-testid="topic-not-found"]');
            expect(error?.getAttribute('title')).toBe('Тема не найдена');
            expect(error?.getAttribute('message')).toBe('Запрашиваемая тема не существует или была удалена.');
            expect(cardIds()).toEqual([]);
        });

        it('shows the load error when the request failed', () => {
            render('load-error');

            const error = spectator.query('[data-testid="topic-load-error"]');
            expect(error?.getAttribute('title')).toBe('Ошибка загрузки');
            expect(error?.getAttribute('message')).toBe('Не удалось загрузить тему. Попробуйте обновить страницу.');
            expect(cardIds()).toEqual([]);
        });
    });

    describe('unread messages', () => {
        const scrolledIds = (): (string | null)[] => scrolled.map(element => element.getAttribute('data-testid'));

        it('marks where they start', () => {
            render(createTopicPage([createMessage(5), createMessage(6), createMessage(7)], 1, 1, 6));

            const divider = spectator.query('[data-testid="topic-unread-divider"]');
            expect(divider).toHaveText('Непрочитанные сообщения');
            expect(divider?.nextElementSibling?.getAttribute('data-testid')).toBe('message-6');
        });

        it('marks nothing in a topic that is all read', () => {
            render(createTopicPage([createMessage(5), createMessage(6)], 1, 1));

            expect(spectator.query('[data-testid="topic-unread-divider"]')).not.toExist();
        });

        it('opens on the mark when the address names the first unread message, without highlighting it', () => {
            render(createTopicPage([createMessage(5), createMessage(6)], 1, 1, 6), { id: '42', messageId: '6' });

            expect(scrolledIds()).toEqual(['topic-unread-divider']);
            expect(scrollBlocks).toEqual(['start']);
            expect(spectator.query('[data-testid="message-6"]')).not.toHaveClass('message-card--anchored');
        });

        it('opens on the mark when the address names no message', () => {
            render(createTopicPage([createMessage(5), createMessage(6)], 2, 2, 6));

            expect(scrolledIds()).toEqual(['topic-unread-divider']);
        });

        it('leaves the opening to another message the address names', () => {
            render(createTopicPage([createMessage(5), createMessage(6)], 1, 1, 6), { id: '42', messageId: '5' });

            expect(scrolledIds()).toEqual(['message-5']);
            expect(spectator.query('[data-testid="message-5"]')).toHaveClass('message-card--anchored');
        });

        describe('reading', () => {
            /** Where each element sits on screen; jsdom lays nothing out. */
            let boxes: Record<string, { top: number; bottom: number }>;

            beforeEach(() => {
                boxes = { 'topic-feed': { top: 0, bottom: FEED_HEIGHT } };
                jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
                    const box = boxes[this.getAttribute('data-testid') ?? ''] ?? { top: -1, bottom: -1 };
                    return { ...box, height: box.bottom - box.top } as DOMRect;
                });
            });

            const markSeen = (): jest.Mock => spectator.inject(ForumReadService).markSeen as jest.Mock;

            const scrollFeed = (): void => {
                spectator.dispatchFakeEvent('[data-testid="topic-feed"]', 'scroll');
            };

            it('reports the last message wholly in the feed once the topic opens', () => {
                boxes['message-6'] = { top: 100, bottom: 300 };
                boxes['message-7'] = { top: 300, bottom: 700 };

                render(createTopicPage([createMessage(5), createMessage(6), createMessage(7)], 1, 1, 6));

                expect(markSeen()).toHaveBeenCalledWith(42, 6);
                expect(markSeen()).not.toHaveBeenCalledWith(42, 7);
            });

            it('reports a message as the reader scrolls it wholly into the feed', () => {
                render(createTopicPage([createMessage(6), createMessage(7)], 1, 1, 6));

                boxes['message-7'] = { top: 100, bottom: 500 };
                scrollFeed();

                expect(markSeen()).toHaveBeenLastCalledWith(42, 7);
            });

            it('reports a message taller than the feed once its end is in it', () => {
                render(createTopicPage([createMessage(6)], 1, 1, 6));

                boxes['message-6'] = { top: -400, bottom: 500 };
                scrollFeed();

                expect(markSeen()).toHaveBeenLastCalledWith(42, 6);
            });

            it('reports nothing the reader had read before', () => {
                boxes['message-5'] = { top: 100, bottom: 300 };

                render(createTopicPage([createMessage(5), createMessage(6)], 1, 1, 6));

                expect(markSeen()).not.toHaveBeenCalled();
            });

            it('reports nothing in a topic that is all read', () => {
                boxes['message-5'] = { top: 100, bottom: 300 };

                render(createTopicPage([createMessage(5)], 1, 1));
                scrollFeed();

                expect(markSeen()).not.toHaveBeenCalled();
            });
        });
    });
});
