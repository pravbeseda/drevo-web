import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

export class HistoryPage extends BasePage {
    readonly tabArticles: Locator = this.page.getByTestId('history-tab-articles');
    readonly tabNews: Locator = this.page.getByTestId('history-tab-news');
    readonly tabPictures: Locator = this.page.getByTestId('history-tab-pictures');
    readonly historyList: Locator = this.page.getByTestId('history-list');
    readonly historyEmpty: Locator = this.page.getByTestId('history-empty');
    readonly historyError: Locator = this.page.getByTestId('history-error');
    readonly inworkHeader: Locator = this.page.getByTestId('history-inwork-header');
    readonly inworkItems: Locator = this.page.getByTestId('inwork-item');
    readonly inworkMarker: Locator = this.page.getByTestId('inwork-marker');
    readonly cancelInworkButton: Locator = this.page.getByTestId('cancel-inwork-button');
    readonly confirmDialogConfirmButton: Locator = this.page.getByTestId('confirmation-dialog-confirm');
    readonly filtersButton: Locator = this.page.getByRole('button', { name: 'Фильтры' });
    /** «Правки участника: …» above the list when the address names one author. */
    readonly authorBanner: Locator = this.page.getByTestId('history-author-banner');
    readonly authorBannerClear: Locator = this.page.getByTestId('history-author-clear');
    readonly uncheckedFilter: Locator = this.page.getByTestId('filter-item').filter({ hasText: 'Непроверенные' });
    /** Every review badge on the page, whichever row it belongs to. */
    readonly reviewBadges: Locator = this.page.getByTestId('review-badge');
    /** Every "Нужен ваш голос" pill on the page, whichever row it belongs to. */
    readonly reviewBadgeVotes: Locator = this.page.getByTestId('review-badge-vote');

    /** History row (`app-articles-history-item`) identified by its title text. */
    historyItemByTitle(title: string): Locator {
        return this.page
            .locator('app-articles-history-item')
            .filter({ has: this.page.getByTestId('title').filter({ hasText: title }) });
    }

    /** The icon of a history row that opens the diff of its version. */
    diffLink(row: Locator): Locator {
        return row.getByTestId('diff-link');
    }

    /** The author's name in a history row, which opens their profile. */
    authorLink(row: Locator): Locator {
        return row.getByTestId('user-link');
    }

    /** Approval status icon of a history row; its class names the status. */
    statusIcon(row: Locator): Locator {
        return row.getByTestId('status-icon');
    }

    /** Status icon of a history row turned into a button that opens the moderation sheet — moderators only. */
    moderateButton(row: Locator): Locator {
        return row.getByTestId('moderate-button');
    }

    /** Review badge (verdict chips and the vote pill) within a history row. */
    reviewBadge(row: Locator): Locator {
        return row.getByTestId('review-badge');
    }

    /** Verdict chips within a history row, each with its own voters tooltip. */
    reviewBadgeChips(row: Locator): Locator {
        return row.getByTestId('review-badge-chip');
    }

    /** Text of each verdict chip within a history row: a count, "Вы" or "Вы +N". */
    reviewBadgeChipTexts(row: Locator): Locator {
        return row.getByTestId('review-badge-chip-text');
    }

    /** Blue "Нужен ваш голос" pill within a history row. */
    reviewBadgeVote(row: Locator): Locator {
        return row.getByTestId('review-badge-vote');
    }

    /** The `+N −M` edit size of a pending history row, both numbers. */
    editSize(row: Locator): Locator {
        return row.getByTestId('edit-size');
    }

    /** Characters the edit added, `+N`, within a history row. */
    editSizeAdded(row: Locator): Locator {
        return row.getByTestId('edit-size-added');
    }

    /** Characters the edit removed, `−M`, within a history row. */
    editSizeRemoved(row: Locator): Locator {
        return row.getByTestId('edit-size-removed');
    }

    async gotoArticles(): Promise<void> {
        await this.page.goto('/history/articles');
    }

    /** Scrolls the list to its end, as far as the rows loaded so far reach. */
    async scrollToEnd(): Promise<void> {
        await this.historyList.evaluate(list => list.scrollTo({ top: list.scrollHeight }));
    }

    async selectUncheckedFilter(): Promise<void> {
        await this.filtersButton.click();
        await this.uncheckedFilter.click();
    }

    async cancelFirstOwnInworkItem(): Promise<void> {
        await this.cancelInworkButton.click();
        await this.confirmDialogConfirmButton.click();
    }

    async waitForReady(): Promise<void> {
        await Promise.race([
            this.historyList.waitFor({ state: 'visible' }),
            this.historyEmpty.waitFor({ state: 'visible' }),
            this.historyError.waitFor({ state: 'visible' }),
        ]);
    }
}
