import { BasePage } from './base.page';

export class PictureDetailPage extends BasePage {
    readonly image = this.page.getByTestId('detail-image');
    readonly title = this.page.getByTestId('detail-title');
    readonly source = this.page.getByTestId('detail-source');
    readonly author = this.page.getByTestId('detail-author');
    readonly dimensions = this.page.getByTestId('detail-dimensions');

    // Articles section
    readonly articlesLoading = this.page.getByTestId('detail-articles-loading');
    readonly articles = this.page.getByTestId('detail-articles');
    readonly articleLinks = this.page.getByTestId('detail-article-link');
    readonly articlesEmpty = this.page.getByTestId('detail-articles-empty');
    readonly articlesError = this.page.getByTestId('detail-articles-error');

    // Pending banners
    readonly pendingBanners = this.page.getByTestId('pending-banner');
    readonly pendingTexts = this.page.getByTestId('pending-banner-text');
    readonly pendingCancel = this.page.getByTestId('pending-banner-cancel');
    readonly pendingApprove = this.page.getByTestId('pending-banner-approve');
    readonly pendingReject = this.page.getByTestId('pending-banner-reject');
    readonly pendingAuthor = this.page.getByTestId('pending-banner-author');
    readonly pendingNewTitle = this.page.getByTestId('pending-banner-new-title');
    readonly pendingNewSource = this.page.getByTestId('pending-banner-new-source');
    readonly pendingReason = this.page.getByTestId('pending-banner-reason');
    readonly pendingNewImage = this.page.getByTestId('pending-banner-new-image');

    // File replacement
    readonly fileInput = this.page.getByTestId('detail-file-input');
    readonly replaceFileAction = this.sidebarAction('sidebar-action-replace-file');

    // Dialog of a text edit and of a file replacement
    readonly editDialogHeading = this.page.getByTestId('picture-edit-dialog-heading');
    readonly editDialogPreview = this.page.getByTestId('picture-edit-dialog-preview');
    readonly editDialogTitle = this.page.getByTestId('picture-edit-dialog-title');
    readonly editDialogSource = this.page.getByTestId('picture-edit-dialog-source');
    readonly editDialogReason = this.page.getByTestId('picture-edit-dialog-reason');
    readonly editDialogConfirm = this.page.getByTestId('picture-edit-dialog-confirm');
    readonly editDialogCancel = this.page.getByTestId('picture-edit-dialog-cancel');

    // Deletion
    readonly deleteAction = this.sidebarAction('sidebar-action-delete');

    // Dialog that asks a non-moderator why to delete
    readonly deleteDialogHeading = this.page.getByTestId('picture-delete-dialog-heading');
    readonly deleteDialogReason = this.page.getByTestId('picture-delete-dialog-reason');
    readonly deleteDialogConfirm = this.page.getByTestId('picture-delete-dialog-confirm');
    readonly deleteDialogCancel = this.page.getByTestId('picture-delete-dialog-cancel');

    // Confirmation dialog of a moderator
    readonly confirmationTitle = this.page.getByTestId('confirmation-dialog-title');
    readonly confirmationConfirm = this.page.getByTestId('confirmation-dialog-confirm');
    readonly confirmationCancel = this.page.getByTestId('confirmation-dialog-cancel');

    // Error states
    readonly loadError = this.page.getByTestId('detail-load-error');
    readonly notFoundError = this.page.getByTestId('detail-error');

    async waitForReady(): Promise<void> {
        await this.image.waitFor({ state: 'visible' });
    }

    /** Open the edit dialog from the title */
    async openEditDialog(): Promise<void> {
        await this.title.click();
        await this.waitForEditDialog();
    }

    /** An opening dialog moves the focus to its first field, so text typed before that lands in the wrong one. */
    async waitForEditDialog(): Promise<void> {
        await this.editDialogHeading.waitFor({ state: 'visible' });
        await this.page.locator('mat-dialog-container:focus-within').waitFor();
    }

    /** How far the dialog's fields scroll, in pixels */
    async editDialogOverflow(): Promise<number> {
        return this.page
            .getByTestId('picture-edit-dialog-body')
            .evaluate(body => body.scrollHeight - body.clientHeight);
    }

    /** Send a deletion request with the reason */
    async requestDeletion(reason: string): Promise<void> {
        await this.openMobileMenu();
        await this.deleteAction.click();
        await this.deleteDialogReason.fill(reason);
        await this.deleteDialogConfirm.click();
    }
}
