import { MessageCardComponent } from './message-card.component';
import { UserLinkComponent } from '../user-link/user-link.component';
import { ClipboardService } from '../../../services/clipboard/clipboard.service';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ClockService } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ForumMessage } from '@drevo-web/shared';
import { avatarNameColor } from '@drevo-web/ui/avatar';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';

function createMessage(overrides: Partial<ForumMessage> = {}): ForumMessage {
    return {
        id: 7,
        parentId: undefined,
        author: { id: 7, name: 'Иванов И.И.' },
        createdAt: new Date('2025-03-15T10:00:00Z'),
        html: '<p>Текст сообщения</p>',
        editable: false,
        ...overrides,
    };
}

const NOW = new Date(2025, 2, 15, 12, 0);

describe('MessageCardComponent', () => {
    let spectator: Spectator<MessageCardComponent>;
    const clockNow = signal(NOW);

    const createComponent = createComponentFactory({
        component: MessageCardComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockProvider(ClockService, { now: clockNow }),
            mockProvider(ClipboardService),
        ],
    });

    beforeEach(() => clockNow.set(NOW));

    const render = (message: ForumMessage, topicId = 42, anchored = false): void => {
        spectator = createComponent({ props: { message, topicPath: ['forum', 'topic', String(topicId)], anchored } });
    };

    it('names the card after the message it shows', () => {
        render(createMessage({ id: 123 }));

        expect(spectator.element.getAttribute('data-testid')).toBe('message-123');
    });

    it('offers the profile of an author with an account from the name', () => {
        render(createMessage({ author: { id: 6, name: 'Петров П.П.' } }));

        expect(spectator.query(UserLinkComponent, { parentSelector: '[data-testid="message-author"]' })?.name()).toBe(
            'Петров П.П.',
        );
    });

    it('shows a guest author as plain text, since a guest has no profile', () => {
        render(createMessage({ author: { id: undefined, name: 'Гость' } }));

        expect(spectator.query('[data-testid="message-author"]')).toHaveExactTrimmedText('Гость');
        expect(spectator.query(UserLinkComponent)).toBeNull();
    });

    it('shows how long ago the message was posted', () => {
        render(createMessage({ createdAt: new Date(2025, 2, 15, 11, 55) }));

        expect(spectator.query('[data-testid="message-date"]')).toHaveExactTrimmedText('5 мин. назад');
    });

    it('ages the posting time as the clock moves', () => {
        render(createMessage({ createdAt: new Date(2025, 2, 15, 11, 55) }));

        clockNow.set(new Date(2025, 2, 15, 13, 0));
        spectator.detectChanges();

        expect(spectator.query('[data-testid="message-date"]')).toHaveExactTrimmedText('1 ч назад');
    });

    it('marks the posting moment up for machines', () => {
        const createdAt = new Date(2025, 2, 15, 11, 55);
        render(createMessage({ createdAt }));

        const date = spectator.query('[data-testid="message-date"]');
        expect(date?.tagName).toBe('TIME');
        expect(date).toHaveAttribute('datetime', createdAt.toISOString());
    });

    it('links a reply to the message it answers', () => {
        spectator = createComponent({
            props: { message: createMessage({ id: 7, parentId: 3 }), topicPath: ['forum', 'topic', '42'] },
        });

        expect(spectator.query('[data-testid="message-reply-to"]')?.getAttribute('href')).toBe('/forum/topic/42/3');
    });

    it('quotes the author and the text of the answered message when it is loaded', () => {
        const parent = createMessage({
            id: 3,
            author: { id: 11, name: 'Андрей Петров' },
            html: '<p>Есть и <a href="#">другая</a> датировка.</p><p>Упомянуть обе?</p>',
        });
        spectator = createComponent({
            props: {
                message: createMessage({ id: 7, parentId: 3 }),
                topicPath: ['forum', 'topic', '42'],
                parent,
            },
        });

        expect(spectator.query('[data-testid="message-quote-author"]')).toHaveExactTrimmedText('Андрей Петров');
        expect(spectator.query('[data-testid="message-quote-text"]')).toHaveExactTrimmedText(
            'Есть и другая датировка. Упомянуть обе?',
        );
    });

    it('leaves the quoted author plain, since the whole quote is a link to the answered message', () => {
        spectator = createComponent({
            props: {
                message: createMessage({ id: 7, parentId: 3 }),
                topicPath: ['forum', 'topic', '42'],
                parent: createMessage({ id: 3, author: { id: 11, name: 'Андрей Петров' } }),
            },
        });

        expect(spectator.query(UserLinkComponent, { parentSelector: '[data-testid="message-reply-to"]' })).toBeNull();
    });

    it('draws the quote in the tone of the answered author', () => {
        const parent = createMessage({ id: 3, author: { id: 11, name: 'Андрей Петров' } });
        spectator = createComponent({
            props: {
                message: createMessage({ id: 7, parentId: 3 }),
                topicPath: ['forum', 'topic', '42'],
                parent,
            },
        });

        expect(spectator.query<HTMLElement>('[data-testid="message-reply-to"]')?.style.color).toBe(
            avatarNameColor('Андрей Петров'),
        );
    });

    it('falls back to a plain reply label when the answered message is on a page not loaded yet', () => {
        spectator = createComponent({
            props: { message: createMessage({ id: 7, parentId: 3 }), topicPath: ['forum', 'topic', '42'] },
        });

        expect(spectator.query('[data-testid="message-reply-to"]')).toHaveExactTrimmedText('в ответ на сообщение');
        expect(spectator.query('[data-testid="message-quote-author"]')).toBeNull();
    });

    it('addresses the answered message under the topic wherever the topic is mounted', () => {
        spectator = createComponent({
            props: {
                message: createMessage({ id: 7, parentId: 3 }),
                topicPath: ['articles', '15', 'forum', 'topic', '42'],
            },
        });

        expect(spectator.query('[data-testid="message-reply-to"]')?.getAttribute('href')).toBe(
            '/articles/15/forum/topic/42/3',
        );
    });

    it('offers no reply link on a message that answers no other one', () => {
        render(createMessage({ id: 7, parentId: undefined }));

        expect(spectator.query('[data-testid="message-reply-to"]')).toBeNull();
    });

    it('renders the body through the wiki renderer', () => {
        render(createMessage({ html: '<p>Текст сообщения</p>' }));

        expect(spectator.query('app-wiki-content')).toBeTruthy();
    });

    it('highlights the card the address anchors on', () => {
        render(createMessage(), 42, true);

        expect(spectator.element).toHaveClass('message-card--anchored');
    });

    it('leaves every other card unhighlighted', () => {
        render(createMessage(), 42, false);

        expect(spectator.element).not.toHaveClass('message-card--anchored');
    });

    it('colours the author in the tone of their avatar', () => {
        render(createMessage({ author: { id: 6, name: 'Петров П.П.' } }));

        expect(spectator.query<HTMLElement>('[data-testid="message-author"]')?.style.color).toBe(
            avatarNameColor('Петров П.П.'),
        );
    });

    describe('within a series of one author', () => {
        const renderInSeries = (props: { seriesStart?: boolean; seriesEnd?: boolean; own?: boolean }): void => {
            spectator = createComponent({
                props: { message: createMessage(), topicPath: ['forum', 'topic', '42'], ...props },
            });
        };

        it('names the author on the first message only', () => {
            renderInSeries({ seriesStart: false });

            expect(spectator.query('[data-testid="message-author"]')).toBeNull();
        });

        it('shows the avatar beside the last message only', () => {
            renderInSeries({ seriesEnd: true });
            expect(spectator.query('[data-testid="message-avatar"]')).toBeTruthy();

            renderInSeries({ seriesEnd: false });
            expect(spectator.query('[data-testid="message-avatar"]')).toBeNull();
        });

        it('draws the bubble tail on the last message only', () => {
            renderInSeries({ seriesEnd: true });
            expect(spectator.element).toHaveClass('message-card--series-end');

            renderInSeries({ seriesEnd: false });
            expect(spectator.element).not.toHaveClass('message-card--series-end');
        });
    });

    describe('a message of the reader', () => {
        beforeEach(() => {
            spectator = createComponent({
                props: { message: createMessage(), topicPath: ['forum', 'topic', '42'], own: true },
            });
        });

        it('is set apart as their own', () => {
            expect(spectator.element).toHaveClass('message-card--own');
        });

        it('carries neither the name nor the avatar', () => {
            expect(spectator.query('[data-testid="message-author"]')).toBeNull();
            expect(spectator.query('[data-testid="message-avatar"]')).toBeNull();
        });
    });

    it('leaves a message of someone else unmarked', () => {
        render(createMessage());

        expect(spectator.element).not.toHaveClass('message-card--own');
    });

    describe('actions', () => {
        function openMenu(): void {
            spectator.click('[data-testid="message-more"]');
            spectator.detectChanges();
        }

        function menuItem(testId: string): HTMLElement {
            const item = document.querySelector<HTMLElement>(`.cdk-overlay-container [data-testid="${testId}"]`);
            if (!item) {
                throw new Error(`No menu item ${testId}`);
            }
            return item;
        }

        beforeEach(() => render(createMessage({ id: 7 })));

        it('answers the message in one click', () => {
            const replies: unknown[] = [];
            spectator.output('reply').subscribe(() => replies.push(true));

            spectator.click('[data-testid="message-reply"]');

            expect(replies).toHaveLength(1);
        });

        it('offers an edit in the menu of a message the reader may edit', () => {
            const edits: unknown[] = [];
            render(createMessage({ id: 7, editable: true }));
            spectator.output('edit').subscribe(() => edits.push(true));

            openMenu();
            menuItem('message-edit').click();

            expect(edits).toHaveLength(1);
        });

        it('offers no edit of a message the reader may not edit', () => {
            openMenu();

            expect(() => menuItem('message-edit')).toThrow();
        });

        it('offers a moderator to delete the message', () => {
            const deletions: unknown[] = [];
            spectator.setInput('canModerate', true);
            spectator.output('delete').subscribe(() => deletions.push(true));

            openMenu();
            menuItem('message-delete').click();

            expect(deletions).toHaveLength(1);
        });

        it('offers nobody else to delete it, even a message they may edit', () => {
            render(createMessage({ id: 7, editable: true }));

            openMenu();

            expect(() => menuItem('message-delete')).toThrow();
        });

        it('quotes the message from its menu', () => {
            const quotes: unknown[] = [];
            spectator.output('quote').subscribe(() => quotes.push(true));

            openMenu();
            menuItem('message-quote').click();

            expect(quotes).toHaveLength(1);
        });

        it('copies the absolute link to the message from its menu', () => {
            const clipboard = spectator.inject(ClipboardService);

            openMenu();
            menuItem('message-copy-link').click();

            expect(clipboard.copy).toHaveBeenCalledWith(`${document.location.origin}/forum/topic/42/7`, {
                success: 'Ссылка скопирована',
                failure: 'Не удалось скопировать ссылку',
            });
        });

        it('keeps the actions shown after a tap on the message, for a screen without hover', () => {
            expect(spectator.element).not.toHaveClass('message-card--actions-shown');

            spectator.click(spectator.element);
            expect(spectator.element).toHaveClass('message-card--actions-shown');

            spectator.click(spectator.element);
            expect(spectator.element).not.toHaveClass('message-card--actions-shown');
        });

        it('keeps the actions shown while one of them is tapped', () => {
            spectator.click(spectator.element);

            spectator.click('[data-testid="message-reply"]');

            expect(spectator.element).toHaveClass('message-card--actions-shown');
        });
    });
});
