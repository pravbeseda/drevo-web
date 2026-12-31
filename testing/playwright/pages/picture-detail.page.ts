import { BasePage } from './base.page';
import { assertIsDefined } from '@drevo-web/shared';
import { Locator } from '@playwright/test';

export class PictureDetailPage extends BasePage {
    readonly image = this.page.getByTestId('detail-image');
    readonly title = this.page.getByTestId('detail-title');
    readonly source = this.page.getByTestId('detail-source');
    readonly author = this.page.getByTestId('detail-author');
    readonly dimensions = this.page.getByTestId('detail-dimensions');

    // Articles section
    readonly articles = this.page.getByTestId('detail-articles');
    readonly articleLinks = this.page.getByTestId('detail-article-link');
    readonly articlesEmpty = this.page.getByTestId('detail-articles-empty');
    readonly articlesError = this.page.getByTestId('detail-articles-error');

    // News section, there only when some news show the picture
    readonly newsSection = this.page.getByTestId('detail-news-section');
    readonly news = this.page.getByTestId('detail-news');
    readonly newsLinks = this.page.getByTestId('detail-news-link');

    // Pending banners
    readonly pendingBanners = this.page.getByTestId('pending-banner');
    readonly pendingTexts = this.page.getByTestId('pending-banner-text');
    readonly pendingCancel = this.page.getByTestId('pending-banner-cancel');
    readonly pendingApprove = this.page.getByTestId('pending-banner-approve');
    readonly pendingReject = this.page.getByTestId('pending-banner-reject');
    readonly pendingAuthor = this.page.getByTestId('pending-banner-author');
    readonly pendingNewTitle = this.page.getByTestId('pending-banner-new-title');
    readonly pendingNewSource = this.page.getByTestId('pending-banner-new-source');
    readonly pendingNewTitleError = this.page.getByTestId('pending-banner-new-title-error');
    readonly pendingReason = this.page.getByTestId('pending-banner-reason');
    readonly pendingNewImage = this.page.getByTestId('pending-banner-new-image');

    // File replacement
    readonly fileInput = this.page.getByTestId('detail-file-input');
    readonly replaceFileAction = this.sidebarAction('sidebar-action-replace-file');

    /** Any open dialog: its container is there at once, its content only after a lazy load */
    readonly dialog = this.page.locator('mat-dialog-container');

    // Dialog of a text edit and of a file replacement
    readonly editDialogHeading = this.page.getByTestId('picture-edit-dialog-heading');
    readonly editDialogError = this.page.getByTestId('picture-edit-dialog-error');
    readonly editDialogPreview = this.page.getByTestId('picture-edit-dialog-preview');
    readonly editDialogTitle = this.page.getByTestId('picture-edit-dialog-title');
    readonly editDialogTitleError = this.page.getByTestId('picture-edit-dialog-title-error');
    readonly editDialogSource = this.page.getByTestId('picture-edit-dialog-source');
    readonly editDialogSourceError = this.page.getByTestId('picture-edit-dialog-source-error');
    readonly editDialogReason = this.page.getByTestId('picture-edit-dialog-reason');
    readonly editDialogConfirm = this.page.getByTestId('picture-edit-dialog-confirm');
    readonly editDialogCancel = this.page.getByTestId('picture-edit-dialog-cancel');

    // Deletion
    readonly deleteAction = this.sidebarAction('sidebar-action-delete');

    // Dialog that asks a non-moderator why to delete
    readonly deleteDialogHeading = this.page.getByTestId('picture-delete-dialog-heading');
    readonly deleteDialogError = this.page.getByTestId('picture-delete-dialog-error');
    readonly deleteDialogReason = this.page.getByTestId('picture-delete-dialog-reason');
    readonly deleteDialogReasonError = this.page.getByTestId('picture-delete-dialog-reason-error');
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

    /** Select the source with the mouse, the way a reader copies a link */
    async selectSourceByMouse(): Promise<void> {
        const box = await this.source.boundingBox();
        assertIsDefined(box, 'The source is not on the page');
        await this.page.mouse.move(box.x + 8, box.y + box.height / 2);
        await this.page.mouse.down();
        await this.page.mouse.move(box.x + 100, box.y + box.height / 2, { steps: 5 });
        await this.page.mouse.up();
    }

    async selectedText(): Promise<string> {
        return this.page.evaluate(() => window.getSelection()?.toString() ?? '');
    }

    /** An opening dialog moves the focus to its first field, so text typed before that lands in the wrong one. */
    async waitForEditDialog(): Promise<void> {
        await this.editDialogHeading.waitFor({ state: 'visible' });
        await this.page.locator('mat-dialog-container:focus-within').waitFor();
    }

    /** How far the text of the field runs out of it, in pixels */
    async textOverflow(field: Locator): Promise<number> {
        return field.evaluate(textArea => textArea.scrollHeight - textArea.clientHeight);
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
