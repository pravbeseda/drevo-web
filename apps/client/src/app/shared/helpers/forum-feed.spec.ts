import { ForumMessage } from '@drevo-web/shared';
import { buildForumFeed } from './forum-feed';

let nextId = 1;

const AUTHOR_IDS = new Map([
    ['Андрей', 11],
    ['Мария', 12],
]);

function message(author: string, createdAt: Date | undefined, overrides: Partial<ForumMessage> = {}): ForumMessage {
    return {
        id: nextId++,
        parentId: undefined,
        author: { id: AUTHOR_IDS.get(author), name: author },
        createdAt,
        html: '<p>Текст</p>',
        ...overrides,
    };
}

const at = (day: number, hour: number, minute: number): Date => new Date(2026, 8, day, hour, minute);

describe('buildForumFeed', () => {
    beforeEach(() => (nextId = 1));

    describe('the reader', () => {
        it('marks the messages the reader wrote as their own', () => {
            const feed = buildForumFeed(
                [message('Андрей', at(12, 10, 0)), message('Мария', at(12, 11, 0))],
                AUTHOR_IDS.get('Мария'),
            );

            expect(feed.map(item => item.own)).toEqual([false, true]);
        });

        it('owns nothing while the reader is unknown, not even a guest message without an id', () => {
            const guest = message('Гость', at(12, 10, 0), { author: { id: undefined, name: 'Гость' } });

            expect(buildForumFeed([guest], undefined)[0].own).toBe(false);
        });
    });

    describe('series', () => {
        it('joins consecutive messages of one author written within minutes', () => {
            const feed = buildForumFeed(
                [message('Андрей', at(12, 10, 0)), message('Андрей', at(12, 10, 4)), message('Андрей', at(12, 10, 8))],
                undefined,
            );

            expect(feed.map(item => [item.seriesStart, item.seriesEnd])).toEqual([
                [true, false],
                [false, false],
                [false, true],
            ]);
        });

        it('starts a new series once five minutes have passed', () => {
            const feed = buildForumFeed(
                [message('Андрей', at(12, 10, 0)), message('Андрей', at(12, 10, 5))],
                undefined,
            );

            expect(feed.map(item => [item.seriesStart, item.seriesEnd])).toEqual([
                [true, true],
                [true, true],
            ]);
        });

        it('keeps apart two people who share a display name', () => {
            const feed = buildForumFeed(
                [
                    message('Андрей', at(12, 10, 0), { author: { id: 11, name: 'Андрей' } }),
                    message('Андрей', at(12, 10, 1), { author: { id: 13, name: 'Андрей' } }),
                ],
                undefined,
            );

            expect(feed.map(item => item.seriesStart && item.seriesEnd)).toEqual([true, true]);
        });

        it('never joins guests, since nothing tells one guest from another', () => {
            const guest = { id: undefined, name: 'Гость' };
            const feed = buildForumFeed(
                [
                    message('Гость', at(12, 10, 0), { author: guest }),
                    message('Гость', at(12, 10, 1), { author: guest }),
                ],
                undefined,
            );

            expect(feed.map(item => item.seriesStart && item.seriesEnd)).toEqual([true, true]);
        });

        it('starts a new series when another author speaks', () => {
            const feed = buildForumFeed([message('Андрей', at(12, 10, 0)), message('Мария', at(12, 10, 1))], undefined);

            expect(feed.map(item => item.seriesStart && item.seriesEnd)).toEqual([true, true]);
        });

        it('starts a new series on a new day, however close the times are', () => {
            const feed = buildForumFeed(
                [message('Андрей', at(12, 23, 58)), message('Андрей', at(13, 0, 1))],
                undefined,
            );

            expect(feed.map(item => item.seriesStart && item.seriesEnd)).toEqual([true, true]);
        });

        it('leaves a message without a date on its own', () => {
            const feed = buildForumFeed(
                [message('Андрей', at(12, 10, 0)), message('Андрей', undefined), message('Андрей', at(12, 10, 1))],
                undefined,
            );

            expect(feed.map(item => item.seriesStart && item.seriesEnd)).toEqual([true, true, true]);
        });
    });

    describe('replies', () => {
        it('carries the answered message along when it is loaded', () => {
            const answered = message('Андрей', at(12, 10, 0));
            const reply = message('Мария', at(12, 11, 0), { parentId: answered.id });

            expect(buildForumFeed([answered, reply], undefined)[1].parent).toBe(answered);
        });

        it('carries nothing for a message that answers no other', () => {
            const first = message('Андрей', at(12, 10, 0));
            const reply = message('Мария', at(12, 11, 0));

            expect(buildForumFeed([first, reply], undefined)[1].parent).toBeUndefined();
        });

        it('carries nothing when the answered message is on a page not loaded yet', () => {
            const reply = message('Мария', at(12, 11, 0), { parentId: 999 });

            expect(buildForumFeed([reply], undefined)[0].parent).toBeUndefined();
        });
    });
});
