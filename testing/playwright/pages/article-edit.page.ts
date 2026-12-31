import { BasePage } from './base.page';
import { Locator } from '@playwright/test';

export class ArticleEditPage extends BasePage {
    /** Root workspace element (data-testid="article-edit") */
    readonly root = this.page.getByTestId('article-edit');
    /** CodeMirror editor container */
    readonly editorContainer = this.page.getByTestId('editor-container');
    /** CodeMirror editable content — its text is the current editor value */
    readonly editorContent = this.editorContainer.locator('.cm-content');
    /** CodeMirror gutter markers for warnings only */
    readonly lintWarningMarkers = this.editorContainer.locator('.cm-lint-marker-warning');
    /** CodeMirror gutter markers for warnings and errors */
    readonly lintMarkers = this.editorContainer.locator('.cm-lint-marker-warning, .cm-lint-marker-error');
    /** CodeMirror lint panel listing the problems */
    readonly lintPanel = this.editorContainer.locator('.cm-panel-lint');
    /** Letters of the minority alphabet outlined in a word that mixes Latin and Cyrillic */
    readonly mixedScriptLetters = this.editorContainer.getByTestId('mixed-script-letter');
    /** Lint message section of a hover tooltip */
    readonly lintTooltip = this.editorContainer.locator('.cm-tooltip-hover .cm-tooltip-lint');
    /** Hover hint naming the alphabet of an outlined letter */
    readonly mixedScriptHint = this.editorContainer.getByTestId('mixed-script-hint');
    /** Validation status indicator; clicking it toggles the lint panel */
    readonly validationIndicator = this.page.getByTestId('validation-indicator');
    /** Warning count inside the validation indicator */
    readonly validationWarning = this.validationIndicator.locator('.validation-indicator__warning');
    /** Save sidebar action button (desktop sidebar or mobile FAB) */
    readonly saveAction = this.sidebarAction('save-action');
    /** Cancel sidebar action button (desktop sidebar or mobile FAB) */
    readonly cancelAction = this.sidebarAction('cancel-action');
    /** Preview formatted content */
    readonly previewContent = this.page.getByTestId('preview-content');
    /** Preview loading spinner */
    readonly previewLoading = this.page.getByTestId('preview-loading');
    /** Preview error message */
    readonly previewError = this.page.getByTestId('preview-error');

    /** Tab buttons (workspace-tab-btn-{index}) */
    readonly tabEditor = this.page.getByTestId('workspace-tab-btn-0');
    readonly tabPreview = this.page.getByTestId('workspace-tab-btn-1');
    readonly tabDiff = this.page.getByTestId('workspace-tab-btn-2');

    async waitForReady(): Promise<void> {
        await this.root.waitFor({ state: 'visible' });
    }

    async clickSave(): Promise<void> {
        await this.saveAction.click();
    }

    /** «Отмена» is always a secondary action, so on a phone it sits in the speed-dial. */
    async clickCancel(): Promise<void> {
        await this.openMobileMenu();
        await this.cancelAction.click();
    }

    /**
     * Where a lint panel fix sits relative to its message: `below` is the gap from the
     * message's bottom to the fix's top, `indent` the fix's left edge minus the message's.
     */
    async lintFixOffset(message: string, label: string): Promise<{ below: number; indent: number }> {
        const [text, fix] = await Promise.all([
            this.lintPanel.getByText(message, { exact: true }).boundingBox(),
            this.lintFixButton(label).boundingBox(),
        ]);
        if (!text || !fix) {
            throw new Error(`No lint message «${message}» with the fix «${label}»`);
        }
        return { below: fix.y - (text.y + text.height), indent: fix.x - text.x };
    }

    /** The fix a lint panel diagnostic offers, by its button label */
    lintFixButton(label: string): Locator {
        return this.lintPanel.getByRole('button', { name: label });
    }

    async applyLintFix(label: string): Promise<void> {
        await this.lintFixButton(label).click();
    }

    async clickPreviewTab(): Promise<void> {
        await this.tabPreview.click();
    }

    /**
     * Type text in the CodeMirror editor, replacing all existing content.
     * Selects through the DOM, not a shortcut: CodeMirror binds select-all to the emulated
     * device's platform, while `ControlOrMeta` follows the host running the tests.
     */
    async typeInEditor(text: string): Promise<void> {
        await this.editorContent.selectText();
        await this.page.keyboard.type(text);
    }

    /** Type wherever focusing the editor leaves the caret: a locked editor takes neither the focus nor the text */
    async tryTyping(text: string): Promise<void> {
        await this.editorContent.focus();
        await this.page.keyboard.type(text);
    }

    /** Type text at the end of the current editor line, keeping the existing content */
    async appendToEditor(text: string): Promise<void> {
        await this.editorContent.click();
        await this.page.keyboard.press('End');
        await this.page.keyboard.type(text);
    }
}
