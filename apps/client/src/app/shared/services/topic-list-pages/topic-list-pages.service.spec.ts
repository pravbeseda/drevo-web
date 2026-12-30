import { TopicListPagesService } from './topic-list-pages.service';
import { ForumMessageRemovalService, RemovedMessage } from '../../../services/forum/forum-message-removal.service';
import { ForumPostingService, PostedText } from '../../../services/forum/forum-posting.service';
import { ForumReadService } from '../../../services/forum/forum-read.service';
import { LoggerService } from '@drevo-web/core';
import { MockLogger, MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { ForumTopic, ForumTopicListResponse } from '@drevo-web/shared';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { Subject, of, throwError } from 'rxjs';

function createItem(id: number): ForumTopic {
    return {
        id,
        title: `Тема ${id}`,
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
}

function createPage(page: number, ids: readonly number[], totalPages = 3): ForumTopicListResponse {
    return { items: ids.map(createItem), total: totalPages * ids.length, page, pageSize: ids.length, totalPages };
}

describe('TopicListPagesService', () => {
    let spectator: SpectatorService<TopicListPagesService>;
    let fetchPage: jest.Mock;
    let logger: MockLogger;
    let removed: Subject<RemovedMessage>;
    let posted: Subject<Pick<PostedText, 'edited' | 'approved'>>;

    const createService = createServiceFactory({
        service: TopicListPagesService,
        mocks: [ForumReadService],
        providers: [mockLoggerProvider()],
    });

    beforeEach(() => {
        removed = new Subject();
        posted = new Subject();
        spectator = createService({
            providers: [
                { provide: ForumMessageRemovalService, useValue: { removed$: removed } },
                { provide: ForumPostingService, useValue: { posted$: posted } },
            ],
        });
        logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;
        fetchPage = jest.fn().mockReturnValue(of(createPage(2, [2])));
    });

    const ids = (): number[] => spectator.service.items().map(item => item.id);

    it('holds the first page it is given', () => {
        spectator.service.reset(createPage(1, [1]), fetchPage);

        expect(ids()).toEqual([1]);
        expect(spectator.service.total()).toBe(3);
        expect(spectator.service.loadState()).toBe('idle');
        expect(fetchPage).not.toHaveBeenCalled();
    });

    it('appends the next page below the loaded ones', () => {
        spectator.service.reset(createPage(1, [1]), fetchPage);

        spectator.service.loadMore();

        expect(fetchPage).toHaveBeenCalledWith(2);
        expect(ids()).toEqual([1, 2]);
        expect(spectator.service.loadState()).toBe('idle');
    });

    /** The server orders by last activity: a reply in a topic not loaded yet pushes a loaded row onto the next page. */
    it('shows a topic the next page repeats once, in its place and with its fresher data', () => {
        const repeated: ForumTopic = { ...createItem(2), lastExcerpt: 'Новый ответ' };
        fetchPage.mockReturnValue(of({ ...createPage(2, [2, 3]), items: [repeated, createItem(3)] }));
        spectator.service.reset(createPage(1, [1, 2]), fetchPage);

        spectator.service.loadMore();

        expect(spectator.service.items()).toEqual([createItem(1), repeated, createItem(3)]);
    });

    it('drops the read states of the topics a page loads, being fresher than them', () => {
        const forumReadService = spectator.inject(ForumReadService);

        spectator.service.reset(createPage(1, [1]), fetchPage);
        spectator.service.loadMore();

        expect(forumReadService.forget).toHaveBeenNthCalledWith(1, [1]);
        expect(forumReadService.forget).toHaveBeenNthCalledWith(2, [2]);
    });

    it('asks for nothing past the last page', () => {
        spectator.service.reset(createPage(3, [1]), fetchPage);

        spectator.service.loadMore();

        expect(fetchPage).not.toHaveBeenCalled();
    });

    it('asks for one page at a time', () => {
        fetchPage.mockReturnValue(new Subject<ForumTopicListResponse>());
        spectator.service.reset(createPage(1, [1]), fetchPage);

        spectator.service.loadMore();
        spectator.service.loadMore();

        expect(fetchPage).toHaveBeenCalledTimes(1);
        expect(spectator.service.loadState()).toBe('loading');
    });

    describe('a failed page', () => {
        beforeEach(() => {
            fetchPage.mockReturnValue(throwError(() => new Error('Network error')));
            spectator.service.reset(createPage(1, [1]), fetchPage);
            spectator.service.loadMore();
        });

        it('keeps the loaded rows and reports the failure', () => {
            expect(ids()).toEqual([1]);
            expect(spectator.service.loadState()).toBe('failed');
            expect(logger.error).toHaveBeenCalledWith('Failed to load more forum topics', expect.any(Error));
        });

        /** The end of the list is still on screen, so loading on sight would retry in a loop. */
        it('waits for the reader to retry', () => {
            fetchPage.mockClear();

            spectator.service.loadMore();

            expect(fetchPage).not.toHaveBeenCalled();
        });

        it('loads the same page again on retry', () => {
            fetchPage.mockReturnValue(of(createPage(2, [2])));

            spectator.service.retry();

            expect(fetchPage).toHaveBeenLastCalledWith(2);
            expect(ids()).toEqual([1, 2]);
            expect(spectator.service.loadState()).toBe('idle');
        });
    });

    /** A reused list — another section, another article — must not take a page of the previous one. */
    it('drops a page still in flight when it starts over', () => {
        const inFlight = new Subject<ForumTopicListResponse>();
        fetchPage.mockReturnValue(inFlight);
        spectator.service.reset(createPage(1, [1]), fetchPage);
        spectator.service.loadMore();

        spectator.service.reset(createPage(1, [9]), fetchPage);
        inFlight.next(createPage(2, [2]));

        expect(ids()).toEqual([9]);
        expect(spectator.service.loadState()).toBe('idle');
    });

    it('pages through the list it started over with', () => {
        const nextFetch = jest.fn().mockReturnValue(of(createPage(2, [10])));
        spectator.service.reset(createPage(1, [1]), fetchPage);

        spectator.service.reset(createPage(1, [9]), nextFetch);
        spectator.service.loadMore();

        expect(fetchPage).not.toHaveBeenCalled();
        expect(ids()).toEqual([9, 10]);
    });

    it('empties the list when it starts over without a page', () => {
        spectator.service.reset(createPage(1, [1]), fetchPage);

        spectator.service.reset(undefined, fetchPage);
        spectator.service.loadMore();

        expect(ids()).toEqual([]);
        expect(spectator.service.total()).toBe(0);
        expect(fetchPage).not.toHaveBeenCalled();
    });

    describe('refresh', () => {
        it('puts the first page, loaded again, on top of the rows it does not hold', () => {
            const answered: ForumTopic = { ...createItem(3), lastExcerpt: 'Новый ответ' };
            fetchPage.mockReturnValue(of(createPage(2, [3, 4])));
            spectator.service.reset(createPage(1, [1, 2]), fetchPage);
            spectator.service.loadMore();
            fetchPage.mockReturnValue(of({ ...createPage(1, [3, 1]), items: [answered, createItem(1)] }));

            spectator.service.refresh();

            expect(fetchPage).toHaveBeenLastCalledWith(1);
            expect(spectator.service.items()).toEqual([answered, createItem(1), createItem(2), createItem(4)]);
        });

        it('goes on paging from the last page loaded before it', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);
            spectator.service.loadMore();
            fetchPage.mockReturnValue(of(createPage(1, [9])));
            spectator.service.refresh();
            fetchPage.mockReturnValue(of(createPage(3, [2, 3])));

            spectator.service.loadMore();

            expect(fetchPage).toHaveBeenLastCalledWith(3);
            expect(ids()).toEqual([9, 1, 2, 3]);
        });

        it('asks again for a page still in flight, whose rows are staler, without waiting for it', () => {
            const stale = new Subject<ForumTopicListResponse>();
            const askedAgain = new Subject<ForumTopicListResponse>();
            const answered: ForumTopic = { ...createItem(2), lastExcerpt: 'Новый ответ' };
            fetchPage.mockReturnValueOnce(stale);
            spectator.service.reset(createPage(1, [1]), fetchPage);
            spectator.service.loadMore();
            fetchPage.mockImplementation((page: number) =>
                page === 1 ? of({ ...createPage(1, [2]), items: [answered] }) : askedAgain,
            );

            spectator.service.refresh();
            stale.next(createPage(2, [2, 3]));

            expect(spectator.service.items()).toEqual([answered, createItem(1)]);
            expect(spectator.service.loadState()).toBe('loading');

            askedAgain.next(createPage(2, [1, 3]));

            expect(spectator.service.items()).toEqual([answered, createItem(1), createItem(3)]);
            expect(spectator.service.loadState()).toBe('idle');
        });

        it('asks for no page below when none was in flight', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);

            spectator.service.refresh();

            expect(fetchPage.mock.calls).toEqual([[1]]);
        });

        it('counts the topic that starts an empty list', () => {
            spectator.service.reset({ ...createPage(1, [], 0), total: 0 }, fetchPage);
            fetchPage.mockReturnValue(of(createPage(1, [9], 1)));

            spectator.service.refresh();

            expect(ids()).toEqual([9]);
            expect(spectator.service.total()).toBe(1);
        });

        it('drops the read states of the topics it loads, being fresher than them', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);
            fetchPage.mockReturnValue(of(createPage(1, [9])));

            spectator.service.refresh();

            expect(spectator.inject(ForumReadService).forget).toHaveBeenLastCalledWith([9]);
        });

        it('keeps the list it has when the first page fails to load', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);
            fetchPage.mockReturnValue(throwError(() => new Error('offline')));

            spectator.service.refresh();

            expect(ids()).toEqual([1]);
            expect(logger.error).toHaveBeenCalled();
        });

        it('drops a refresh that a new list replaced before it arrived', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);
            const slowRefresh = new Subject<ForumTopicListResponse>();
            fetchPage.mockReturnValue(slowRefresh);
            spectator.service.refresh();

            spectator.service.reset(createPage(1, [5]), jest.fn());
            slowRefresh.next(createPage(1, [9, 1]));

            expect(ids()).toEqual([5]);
        });

        it('does nothing before there is a list', () => {
            spectator.service.refresh();
            spectator.service.reset(undefined, fetchPage);
            spectator.service.refresh();

            expect(fetchPage).not.toHaveBeenCalled();
        });
    });

    describe('a posted text', () => {
        it.each([
            ['a reply, whose topic now heads the list', { edited: false, approved: true }],
            ['an edit, which the list may quote', { edited: true, approved: true }],
            ['an edit that takes the message out of its topic', { edited: true, approved: false }],
        ])('loads the first page again after %s', (_case, text) => {
            spectator.service.reset(createPage(1, [1]), fetchPage);

            posted.next(text);

            expect(fetchPage.mock.calls).toEqual([[1]]);
        });

        it('changes nothing while a reply waits for a moderator', () => {
            spectator.service.reset(createPage(1, [1]), fetchPage);

            posted.next({ edited: false, approved: false });

            expect(fetchPage).not.toHaveBeenCalled();
        });
    });

    describe('a deletion', () => {
        const announce = (opensTopic: boolean): void => removed.next({ topicId: 1, messageId: 10, opensTopic });

        it('of a message loads the first page again, which may quote it', () => {
            spectator.service.reset(createPage(1, [1, 2]), fetchPage);

            announce(false);

            expect(fetchPage.mock.calls).toEqual([[1]]);
            expect(ids()).toContain(1);
        });

        it('of a topic drops its row at once and loads the first page again, which another topic has moved onto', () => {
            const firstPage = new Subject<ForumTopicListResponse>();
            spectator.service.reset(createPage(1, [1, 2]), fetchPage);
            fetchPage.mockReturnValue(firstPage);

            announce(true);
            expect(ids()).toEqual([2]);

            firstPage.next(createPage(1, [2, 3]));
            expect(fetchPage.mock.calls).toEqual([[1]]);
            expect(ids()).toEqual([2, 3]);
        });

        it('asks for nothing when there is no list', () => {
            spectator.service.reset(undefined, fetchPage);

            announce(true);

            expect(fetchPage).not.toHaveBeenCalled();
        });

        it('misses no topic that moved up from a page not loaded yet', () => {
            const server = [1, 2, 3, 4, 5, 6];
            fetchPage.mockImplementation((page: number) => of(createPage(page, server.slice(page * 2 - 2, page * 2))));
            spectator.service.reset(createPage(1, [1, 2]), fetchPage);
            spectator.service.loadMore();
            server.shift();

            announce(true);
            spectator.service.loadMore();
            spectator.service.loadMore();

            expect(ids()).toEqual([2, 3, 4, 5, 6]);
        });
    });
});
