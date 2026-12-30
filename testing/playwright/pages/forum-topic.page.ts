import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

export class ForumTopicPage extends BasePage {
    /** The topic's title and what it hangs off live in the app header, not on the topic itself. */
    readonly title = this.page.getByTestId('page-title');
    readonly subtitle = this.page.getByTestId('page-subtitle');
    readonly subtitleLink = this.page.getByTestId('page-subtitle-link');
    /** The messages, and the element they scroll in. */
    readonly feed = this.page.getByTestId('topic-feed');
    /** OverlayScrollbars draws the scrollbar and takes no test id, so its own classes are the only hook. */
    readonly feedScrollbarHandle = this.feed.locator('.os-scrollbar-vertical .os-scrollbar-handle');
    readonly unreadDivider = this.page.getByTestId('topic-unread-divider');
    readonly composer = this.page.getByTestId('topic-composer');
    readonly replyTo = this.page.getByTestId('message-reply-to');
    readonly notFound = this.page.getByTestId('topic-not-found');
    readonly errorTitle = this.page.getByTestId('error-title');
    readonly errorMessage = this.page.getByTestId('error-message');
    readonly loadError = this.page.getByTestId('topic-load-error');
    readonly composerEditor = this.page.getByTestId('composer-editor');
    readonly composerText = this.composerEditor.locator('.cm-content');
    readonly composerGutter = this.composerEditor.locator('.cm-gutters');
    /** CodeMirror's own box inside the field, which paints the field's fill. */
    readonly composerField = this.composerEditor.locator('.cm-editor');
    readonly send = this.page.getByTestId('forum-send');
    /** The line above the field: the answered message, or the one being edited. */
    readonly composerTarget = this.page.getByTestId('composer-target');
    readonly composerTargetHeading = this.page.getByTestId('composer-target-heading');
    readonly cancelTarget = this.page.getByTestId('composer-target-cancel');
    readonly composerError = this.page.getByTestId('composer-error');
    readonly composerActions = this.page.getByTestId('composer-actions');
    readonly composerFrame = this.page.getByTestId('composer-frame');
    readonly composerExpand = this.page.getByTestId('composer-expand');

    /** The feed renders only once the topic has resolved. */
    async waitForReady(): Promise<void> {
        await this.feed.waitFor({ state: 'visible' });
    }

    /** A message card names the message rather than its position in the list. */
    message(id: number): Locator {
        return this.page.getByTestId(`message-${id}`);
    }

    /** A picture inside a message, as the wiki markup puts it there. */
    messagePicture(id: number): Locator {
        return this.message(id).locator('img');
    }

    /** The frame the wiki markup draws around a picture and its caption. */
    messagePictureFrame(id: number): Locator {
        return this.message(id).locator('.pic');
    }

    /** A paragraph of the message's own text, outside any quote. */
    messageParagraph(id: number): Locator {
        return this.message(id).locator('app-wiki-content p').first();
    }

    /** A quote of `>` lines as the formatter renders it; depth 2 is the quote inside one. */
    messageQuote(id: number, depth = 1): Locator {
        return this.message(id)
            .locator(Array.from({ length: depth }, () => 'blockquote.quote').join(' '))
            .first();
    }

    /** The size the element's text is set in. */
    fontSizePx(element: Locator): Promise<number> {
        return element.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
    }

    /** The width of the bar along the element's left edge — 0 when it draws none. */
    leftBarPx(element: Locator): Promise<number> {
        return element.evaluate(node => parseFloat(getComputedStyle(node).borderLeftWidth));
    }

    /** How many lines the element's own text takes on screen, its child elements aside. */
    ownTextLineCount(element: Locator): Promise<number> {
        return element.evaluate(node => {
            const tops = new Set<number>();
            for (const child of Array.from(node.childNodes)) {
                if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) {
                    continue;
                }
                const range = document.createRange();
                range.selectNodeContents(child);
                for (const rect of Array.from(range.getClientRects())) {
                    tops.add(Math.round(rect.top));
                }
            }
            return tops.size;
        });
    }

    /** The name over a message; the reader's own messages carry none. */
    messageAuthor(id: number): Locator {
        return this.message(id).getByTestId('message-author');
    }

    /** When a message was posted, as the card words it. */
    messageDate(id: number): Locator {
        return this.message(id).getByTestId('message-date');
    }

    /** What the highlight actually paints — a token that resolves to nothing would match the plain card. */
    messageBackground(id: number): Promise<string> {
        return this.message(id).evaluate(element => getComputedStyle(element).backgroundColor);
    }

    /** How many whole pixels of a bubble its tail paints over — a translucent fill shows any of them twice. */
    messageTailOverlap(id: number): Promise<number> {
        return this.message(id)
            .getByTestId('message-bubble')
            .evaluate(bubble => {
                const tail = getComputedStyle(bubble, '::before');
                const start = parseFloat(tail.left);
                const end = start + parseFloat(tail.width);
                return Math.round(Math.max(0, Math.min(end, bubble.clientWidth) - Math.max(start, 0)));
            });
    }

    /** Moves the feed to one of its ends, as far as a reader's wheel would. */
    scrollTo(end: 'top' | 'bottom'): Promise<void> {
        return this.feed.evaluate((feed, to) => {
            feed.scrollTop = to === 'top' ? 0 : feed.scrollHeight;
        }, end);
    }

    /** How far the feed is from its end — 0 when the reader is at the last message. */
    distanceToBottom(): Promise<number> {
        return this.feed.evaluate(feed => feed.scrollHeight - feed.clientHeight - feed.scrollTop);
    }

    /** How far the messages end above the bottom of the feed — 0 when they reach it. */
    emptySpaceBelowMessages(): Promise<number> {
        return this.feed.evaluate(feed => {
            const messages = feed.querySelector('[data-testid="topic-messages"]');
            return messages
                ? feed.getBoundingClientRect().bottom - messages.getBoundingClientRect().bottom
                : Number.NaN;
        });
    }

    /** How far a card's actions stick out past the top or bottom of the feed — 0 when they are within it. */
    actionsOutsideFeedPx(id: number): Promise<number> {
        return this.outsideFeedPx(id, 'message-reply');
    }

    /** How far a card's avatar sticks out past the top or bottom of the feed — 0 when it is within it. */
    avatarOutsideFeedPx(id: number): Promise<number> {
        return this.outsideFeedPx(id, 'message-avatar');
    }

    /** The ↩ of a card. */
    async answer(id: number): Promise<void> {
        await this.revealActions(id);
        await this.message(id).getByTestId('message-reply').click();
    }

    /** «Цитировать» from the ⋯ menu of a card. */
    async quote(id: number): Promise<void> {
        await this.openMenu(id);
        await this.page.getByTestId('message-quote').click();
    }

    /** «Редактировать» in the open ⋯ menu; only a message the reader may edit has it. */
    readonly menuEdit = this.page.getByTestId('message-edit');

    /** «Редактировать» from the ⋯ menu of a card. */
    async edit(id: number): Promise<void> {
        await this.openMenu(id);
        await this.menuEdit.click();
    }

    /** «Удалить» from the ⋯ menu of a card; only a moderator has it. */
    async delete(id: number): Promise<void> {
        await this.openMenu(id);
        await this.page.getByTestId('message-delete').click();
    }

    async openMenu(id: number): Promise<void> {
        await this.revealActions(id);
        await this.message(id).getByTestId('message-more').click();
        await this.page.getByTestId('message-quote').waitFor();
    }

    private outsideFeedPx(id: number, testId: string): Promise<number> {
        return this.message(id)
            .getByTestId(testId)
            .evaluate(part => {
                const feed = part.closest('[data-testid="topic-feed"]')?.getBoundingClientRect();
                const box = part.getBoundingClientRect();
                return feed
                    ? Math.round(Math.max(0, feed.top - box.top) + Math.max(0, box.bottom - feed.bottom))
                    : Number.NaN;
            });
    }

    /** A card shows its actions on hover, or on a tap on a screen without hover. */
    private async revealActions(id: number): Promise<void> {
        const canHover = await this.page.evaluate(() => matchMedia('(hover: hover)').matches);
        if (canHover) {
            await this.message(id).hover();
        } else {
            await this.message(id).tap();
        }
    }

    composerHeight(): Promise<number> {
        return this.composerEditor.evaluate(host => host.getBoundingClientRect().height);
    }

    /** Height the composer's editor keeps beyond its text — none when the field is sized to what it holds. */
    composerSpareHeight(): Promise<number> {
        return this.composerEditor.evaluate(host => {
            const editor = host.querySelector('.cm-editor');
            const content = host.querySelector('.cm-content');
            return editor && content
                ? Math.round(editor.getBoundingClientRect().height - content.getBoundingClientRect().height)
                : Number.NaN;
        });
    }

    /** How far the middle of the refusal sits from the frame's top edge — none when it is cut into that edge. */
    async composerErrorOffset(): Promise<number | undefined> {
        const [frame, error] = await Promise.all([this.composerFrame.boundingBox(), this.composerError.boundingBox()]);
        return frame && error ? Math.round(Math.abs(error.y + error.height / 2 - frame.y)) : undefined;
    }

    /**
     * Puts the text in as one input rather than key by key, so a line break gets
     * through on a phone too: on Android CodeMirror leaves Enter to the on-screen
     * keyboard, which device emulation does not have.
     */
    async write(text: string): Promise<void> {
        await this.composerText.click();
        await this.page.keyboard.insertText(text);
    }

    /** Writes on where the cursor is, without a click that would move it. */
    async writeOn(text: string): Promise<void> {
        await this.page.keyboard.insertText(text);
    }

    /** ↑ in the field, which opens the reader's last message when there is nothing in it. */
    async pressUp(): Promise<void> {
        await this.composerText.press('ArrowUp');
    }

    async pressEscape(): Promise<void> {
        await this.composerText.press('Escape');
    }

    /** Ctrl+Enter, ⌘+Enter on a Mac. */
    async sendByShortcut(): Promise<void> {
        await this.page.keyboard.press('ControlOrMeta+Enter');
    }
}
