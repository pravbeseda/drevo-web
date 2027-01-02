import { BasePage } from './base.page';
import { Locator, Page } from '@playwright/test';

/** Page Object for `app-remarks`: the remarks on an edit beside a version's text, and the drafts of new ones. */
export class RemarksPage extends BasePage {
    readonly list: Locator;
    readonly count: Locator;
    readonly addButton: Locator;
    readonly error: Locator;
    readonly retryButton: Locator;
    readonly cards: Locator;
    /** The block over the drafts that counts them and says who sees them. */
    readonly draftsBlock: Locator;
    readonly drafts: Locator;
    readonly publishAllButton: Locator;
    readonly removeAllButton: Locator;
    /** The words chosen in the text, at the bottom of the window. */
    readonly chosenWords: Locator;
    readonly writeAboutWordsButton: Locator;
    readonly letWordsGoButton: Locator;
    /** What a remark says, at the bottom of a narrow window after a jump to its words. */
    readonly jumpedTo: Locator;
    readonly toCardButton: Locator;
    // The formatted text is HTML of the API and the marks are put into it, so neither carries a test id of ours.
    private readonly text: Locator;
    readonly marks: Locator;
    readonly badges: Locator;

    /** `text` is what holds the text with the marks: that of a version's page unless another is given. */
    constructor(page: Page, text: Locator = page.locator('app-wiki-content')) {
        super(page);
        this.list = page.getByTestId('remarks');
        this.count = page.getByTestId('remarks-count');
        this.addButton = page.getByTestId('remarks-add');
        this.error = page.getByTestId('remarks-error');
        this.retryButton = page.getByTestId('remarks-retry');
        this.cards = page.getByTestId('remark-card');
        this.draftsBlock = page.getByTestId('remark-drafts');
        this.drafts = page.getByTestId('remark-draft');
        this.publishAllButton = page.getByTestId('remark-drafts-publish');
        this.removeAllButton = page.getByTestId('remark-drafts-remove');
        this.chosenWords = page.getByTestId('remark-bar-words');
        this.writeAboutWordsButton = page.getByTestId('remark-bar-write');
        this.letWordsGoButton = page.getByTestId('remark-bar-cancel');
        this.jumpedTo = page.getByTestId('remark-bar-shown');
        this.toCardButton = page.getByTestId('remark-bar-to-card');
        this.text = text;
        this.marks = this.text.locator('mark');
        this.badges = this.text.locator('.remark-badge');
    }

    async waitForReady(): Promise<void> {
        await this.count.waitFor({ state: 'visible' });
    }

    card(text: string): Locator {
        return this.cards.filter({ hasText: text });
    }

    /** The text field of a draft, by its place among the drafts. */
    draftText(index: number): Locator {
        return this.drafts.nth(index).getByTestId('remark-draft-text').locator('textarea');
    }

    draftRefusal(index: number): Locator {
        return this.drafts.nth(index).getByTestId('remark-draft-refusal');
    }

    async writeDraft(text: string): Promise<void> {
        const index = await this.drafts.count();
        await this.addButton.click();
        await this.draftText(index).fill(text);
    }

    async publishDraft(index: number): Promise<void> {
        await this.drafts.nth(index).getByTestId('remark-draft-publish').click();
    }

    async deleteRemark(text: string): Promise<void> {
        const card = this.card(text);
        await card.getByTestId('remark-delete').click();
        await card.getByTestId('remark-delete-confirm').click();
    }

    /** The quote of a card or of a draft, which leads to its words. */
    quoteOf(item: Locator): Locator {
        return item.getByTestId('remark-quote');
    }

    versionLinkOf(card: Locator): Locator {
        return card.getByTestId('remark-version-link');
    }

    draftNote(index: number): Locator {
        return this.drafts.nth(index).getByTestId('remark-draft-no-place');
    }

    /** What the reader has selected on the page. */
    get selection(): Promise<string> {
        return this.page.evaluate(() => getSelection()?.toString() ?? '');
    }

    async bringTextUp(words: string): Promise<void> {
        await this.text.getByText(words).first().scrollIntoViewIfNeeded();
    }

    async scrollListToStart(): Promise<void> {
        await this.list.evaluate(list => list.scrollTo(0, 0));
    }

    /** Drag the mouse from the first letter of `first` to the last one of `last`. */
    async chooseWords(first: string, last = first): Promise<void> {
        const start = await this.letterOf(first, 0);
        const end = await this.letterOf(last, last.length);
        await this.page.mouse.move(start.x, start.y);
        await this.page.mouse.down();
        await this.page.mouse.move(end.x, end.y, { steps: 5 });
        await this.page.mouse.up();
    }

    /** Where the letter at `offset` of the words begins on the screen. */
    private letterOf(words: string, offset: number): Promise<{ readonly x: number; readonly y: number }> {
        return this.text.evaluate(
            (text, [sought, at]) => {
                const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
                while (walker.nextNode()) {
                    const node = walker.currentNode as Text;
                    const from = node.data.indexOf(sought);
                    if (from >= 0) {
                        const range = document.createRange();
                        range.setStart(node, from + at);
                        range.setEnd(node, from + at);
                        const { x, y, height } = range.getBoundingClientRect();
                        return { x, y: y + height / 2 };
                    }
                }
                throw new Error(`No «${sought}» in the text`);
            },
            [words, offset] as const,
        );
    }

    /** Scroll the page, not the list beside its text. */
    async scrollPageToEnd(): Promise<void> {
        await this.page.locator('#content').evaluate(content => content.scrollTo(0, content.scrollHeight));
    }

    /** Whether the list stands to the right of `text` rather than over it. */
    async isBeside(text: Locator): Promise<boolean> {
        const [list, other] = await Promise.all([this.list.boundingBox(), text.boundingBox()]);
        if (!list || !other) {
            throw new Error('The list or the text is not on the page');
        }
        return list.x >= other.x + other.width;
    }
}
