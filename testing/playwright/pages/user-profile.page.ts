import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

/** A user's profile, on the user page or in the modal a user name opens. */
export class UserProfilePage extends BasePage {
    readonly name: Locator = this.page.getByTestId('profile-name');
    readonly rank: Locator = this.page.getByTestId('profile-rank');
    readonly registered: Locator = this.page.getByTestId('profile-registered');
    readonly articleTile: Locator = this.page.getByTestId('tile-articles');
    readonly articleCount: Locator = this.page.getByTestId('tile-articles-count');
    readonly articlePending: Locator = this.page.getByTestId('tile-articles-pending');
    readonly activityMonths: Locator = this.page.getByTestId('activity-month');
    readonly recentEditTitles: Locator = this.page.getByTestId('recent-edit-title');
    readonly profileTab: Locator = this.page.getByTestId('tab-profile');
    readonly notFound: Locator = this.page.getByTestId('user-not-found');

    readonly modal: Locator = this.page.getByRole('dialog');
    readonly modalName: Locator = this.modal.getByTestId('profile-name');
    readonly modalPageLink: Locator = this.modal.getByTestId('user-profile-page-link');
    readonly modalArticleTile: Locator = this.modal.getByTestId('tile-articles');
    readonly modalClose: Locator = this.modal.getByTestId('user-profile-modal-close');

    /** Whether the person sits beside the activity, or above it, judged by where the name and the first tile land. */
    async layout(): Promise<'columns' | 'stacked'> {
        const name = await this.name.boundingBox();
        const tile = await this.articleTile.boundingBox();
        if (!name || !tile) throw new Error('The profile is not laid out');
        return tile.x >= name.x + name.width ? 'columns' : 'stacked';
    }

    async goto(login: string): Promise<void> {
        await this.page.goto(`/users/${encodeURIComponent(login)}`);
    }

    async waitForReady(): Promise<void> {
        await this.name.waitFor();
    }
}
