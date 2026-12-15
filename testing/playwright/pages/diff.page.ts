import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

export class DiffPage extends BasePage {
    readonly error: Locator = this.page.getByTestId('diff-error');
    readonly meta: Locator = this.page.getByTestId('diff-meta');
    /** The dates of the compared versions, the previous one first. */
    readonly versionLinks: Locator = this.meta.getByTestId('version-pair-link');
    readonly toggleButton: Locator = this.sidebarAction('diff-toggle');
    /** Moderation sidebar action (desktop sidebar or mobile FAB, moderators only) */
    readonly moderationAction: Locator = this.sidebarAction('moderation-action');

    readonly cmDiff: Locator = this.page.getByTestId('diff-cm');
    readonly jsDiff: Locator = this.page.getByTestId('diff-js');

    // CodeMirror builds its own DOM, which cannot carry data-testid: its class names are the stable markers.
    readonly changedLine: Locator = this.cmDiff.locator('.cm-changedLine, .cm-inlineChangedLine').first();
    readonly changedText: Locator = this.cmDiff.locator('.cm-changedText').first();
    readonly deletedText: Locator = this.cmDiff.locator('.cm-deletedText').first();
    readonly deletedChunk: Locator = this.cmDiff.locator('.cm-deletedChunk').first();
    readonly changeMarker: Locator = this.cmDiff.locator('.cm-changedLineGutter, .cm-inlineChangedLineGutter').first();
    readonly cmCollapsedLines: Locator = this.cmDiff.locator('.cm-collapsedLines').first();
    // The JsDiff view injects its markup through innerHTML, and the sanitizer strips data-testid from it.
    readonly jsDiffCollapsedLines: Locator = this.jsDiff.locator('.diff-collapsed-lines').first();

    async waitForReady(): Promise<void> {
        await Promise.race([this.meta.waitFor({ state: 'visible' }), this.error.waitFor({ state: 'visible' })]);
    }
}
