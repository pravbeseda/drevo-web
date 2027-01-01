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

    constructor(page: Page) {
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
