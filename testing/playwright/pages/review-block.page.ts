import { BasePage } from './base.page';
import { Locator, Page } from '@playwright/test';

/**
 * Page Object for the shared `app-review-block` (people's review form). Used on
 * the version view, the diff page and the moderation sheet — exposes the votes,
 * the vote form, status pills and the collapsible comment field with its
 * Save/Clear actions.
 */
export class ReviewBlockPage extends BasePage {
    readonly block: Locator;
    /** The header of a collapsible block, which opens and closes it. */
    readonly toggle: Locator;
    /** How many reviews carry a comment, as a collapsible block's header counts them; hidden at none. */
    readonly commentCount: Locator;
    readonly form: Locator;
    readonly loadError: Locator;
    /** The mark a collapsible block's header carries when the votes failed to load. */
    readonly loadFailedMark: Locator;
    readonly comments: Locator;
    readonly commentInput: Locator;
    readonly saveButton: Locator;
    readonly clearButton: Locator;

    /** `scope` picks one block where the page shows two: the moderation sheet over the page it was opened from. */
    constructor(
        page: Page,
        private readonly scope: Page | Locator = page,
    ) {
        super(page);
        this.block = scope.getByTestId('review-block');
        this.toggle = scope.getByTestId('review-toggle');
        this.commentCount = scope.getByTestId('review-comment-count');
        this.form = scope.getByTestId('review-form');
        this.loadError = scope.getByTestId('review-load-error');
        this.loadFailedMark = scope.getByTestId('review-load-failed-mark');
        this.comments = scope.getByTestId('review-comment');
        this.commentInput = scope.getByTestId('review-comment-input');
        this.saveButton = scope.getByTestId('review-save');
        this.clearButton = scope.getByTestId('review-clear');
    }

    /** A status pill by its numeric value (0 undecided, 1 approve, 2 suggest, 3 disagree). */
    status(value: number): Locator {
        return this.scope.getByTestId(`toggle-${value}`);
    }

    /** Click a status pill, exactly as a user would. */
    async selectStatus(value: number): Promise<void> {
        await this.status(value).locator('button').click();
    }

    async writeComment(text: string): Promise<void> {
        await this.commentInput.locator('textarea').fill(text);
    }

    async waitForReady(): Promise<void> {
        await this.form.waitFor({ state: 'visible' });
    }
}
