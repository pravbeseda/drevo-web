import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

export class ArticlePage extends BasePage {
    readonly root = this.page.getByTestId('article-page');
    readonly error = this.page.getByTestId('article-error');
    readonly notFound = this.page.getByTestId('article-not-found');
    readonly content = this.page.getByTestId('article-content');

    // Article content is legacy HTML injected via innerHTML — it cannot carry
    // `data-testid`. The `.pic` class is the structural marker the app itself
    // keys off (`closest('.pic')` in ArticleContentComponent), so it is a stable
    // selector here despite the usual data-testid convention.
    /** Image rendered inside legacy `.pic` markup in the article content */
    readonly pictureImage = this.content.locator('.pic img');
    /** Link wrapping the picture inside `.pic` markup */
    readonly pictureLink = this.content.locator('.pic a');
    readonly versionBanner = this.page.getByTestId('version-banner');
    /** «Внимание, эта версия текста устарела!» inside the version banner */
    readonly versionOutdatedWarning = this.versionBanner.getByTestId('version-outdated');
    readonly versionBannerCurrentLink = this.versionBanner.getByRole('link', {
        name: 'Перейти к текущей версии статьи',
    });
    readonly historyEmpty = this.page.getByTestId('history-empty');
    readonly historyError = this.page.getByTestId('history-error');
    readonly forumTopics = this.page.getByTestId('topic-item');
    readonly forumEmpty = this.page.getByTestId('article-forum-empty');
    /** The list of discussions scrolls itself, inside the pane that holds it. */
    readonly forumScroller = this.page.getByTestId('topic-list');

    readonly forumPanes = this.page.getByTestId('forum-panes');
    readonly forumList = this.page.getByTestId('forum-panes-list');

    /** One discussion of this article, by its title. */
    forumTopic(title: string): Locator {
        return this.page.getByTestId('topic-title').filter({ hasText: title });
    }

    readonly tabArticle = this.page.getByTestId('tab-article');
    readonly tabNews = this.page.getByTestId('tab-news');
    readonly tabForum = this.page.getByTestId('tab-forum');
    readonly tabHistory = this.page.getByTestId('tab-history');
    readonly tabLinkedhere = this.page.getByTestId('tab-linkedhere');

    /** «Редактировать» in the sidebar (desktop sidebar or mobile FAB, offered to readers who may edit) */
    readonly editAction = this.sidebarAction('edit-action');
    /** «Редактировать» in either layout, shown or not — for asserting it is not offered at all */
    readonly editActionInAnyLayout = this.page.getByTestId('edit-action');
    /** «Содержание», which every article offers: once it is in, so are the other sidebar actions */
    readonly tableOfContentsActionInAnyLayout = this.page.getByTestId('toc-action').first();
    /** Moderation sidebar action button (desktop sidebar or mobile FAB, visible for moderators only) */
    readonly moderationAction = this.sidebarAction('moderation-action');
    /** Approve button inside the moderation panel */
    readonly moderationApproveButton = this.page.getByTestId('moderation-approve-button');
    /** Send to review button inside the moderation panel */
    readonly moderationReviewButton = this.page.getByTestId('moderation-review-button');
    /** Reject button inside the moderation panel */
    readonly moderationRejectButton = this.page.getByTestId('moderation-reject-button');

    async waitForReady(): Promise<void> {
        await this.root.waitFor({ state: 'visible' });
    }

    async waitForError(): Promise<void> {
        await this.error.waitFor({ state: 'visible' });
    }

    /** A link inside the legacy article HTML, found by its exact `href` */
    contentLink(href: string): Locator {
        return this.content.locator(`a[href="${href}"]`);
    }

    /** A footnote marker in the legacy article HTML — `.link-note` is the class the app's footnote handler keys off */
    footnoteMarker(label: string): Locator {
        return this.content.locator('a.link-note', { hasText: label });
    }

    /** «Сноска N» in the head of the footnote sheet */
    readonly footnoteLabel = this.page.getByTestId('footnote-modal-label');

    /** A link inside the footnote sheet's legacy HTML, found by its exact `href` */
    footnoteLink(href: string): Locator {
        return this.page.getByTestId('footnote-modal-content').locator(`a[href="${href}"]`);
    }

    /** Left-click the article picture — expected to open the lightbox */
    async clickPicture(): Promise<void> {
        await this.pictureImage.click();
    }

    /**
     * Middle-click the article picture link; resolves to whether the app cancelled
     * the browser's native "open in a new tab". The probe cancels it afterwards, so
     * no second tab opens — a background tab can stall in headless Chromium (#333).
     */
    async middleClickPicture(): Promise<boolean> {
        const defaultPrevented = this.page.evaluate(
            () =>
                new Promise<boolean>(resolve => {
                    window.addEventListener(
                        'auxclick',
                        event => {
                            resolve(event.defaultPrevented);
                            event.preventDefault();
                        },
                        { once: true },
                    );
                }),
        );
        await this.pictureLink.click({ button: 'middle' });
        return defaultPrevented;
    }
}
