import { BasePage } from './base.page';
import { ReviewBlockPage } from './review-block.page';
import { Locator } from '@playwright/test';

type SheetMode = 'unified' | 'side-by-side' | 'source';
type SheetEngine = 'codemirror' | 'js-diff' | 'diff-match-patch';

/** The moderation sheet the «Модерация» action opens, on any page. */
export class ModerationSheetPage extends BasePage {
    readonly head = this.page.getByTestId('moderation-sheet-head');
    /** The name of the page whose version is moderated. */
    readonly title = this.head.getByTestId('moderation-sheet-title');
    /** The dates of the compared versions, the previous one first. */
    readonly versionLinks = this.head.getByTestId('version-pair-link');
    readonly closeButton = this.page.getByTestId('moderation-sheet-close');
    readonly textPane = this.page.getByTestId('moderation-sheet-text');
    /** The sheet's own reviews; the page under it may show the same version's block. */
    readonly reviews = new ReviewBlockPage(this.page, this.textPane);
    readonly decisionPane = this.page.getByTestId('moderation-sheet-decision');
    /** The name of the version's author, which opens their profile. */
    readonly authorLink = this.decisionPane.getByTestId('user-link');
    readonly textTab = this.page.getByTestId('moderation-sheet-tab-text');
    readonly decisionTab = this.page.getByTestId('moderation-sheet-tab-decision');

    readonly checkWholeText = this.page.getByTestId('moderation-check-full');
    readonly checkChanges = this.page.getByTestId('moderation-check-changes');
    readonly verdict = this.page.getByTestId('moderation-check-verdict');
    readonly findings = this.page.getByTestId('moderation-check-item');
    readonly comment = this.page.getByTestId('moderation-comment').locator('textarea');
    readonly approveButton = this.page.getByTestId('moderation-approve-button');
    readonly aiToggle = this.page.getByTestId('moderation-check-ai-toggle');
    readonly aiKeyField = this.page.getByTestId('moderation-check-ai-key');
    readonly aiKey = this.aiKeyField.locator('input');
    readonly aiThresholds = this.page.getByTestId('moderation-check-ai-thresholds');
    readonly aiFindingThreshold = this.page.getByTestId('moderation-check-ai-finding').locator('input');
    readonly aiSave = this.page.getByTestId('moderation-check-ai-save');
    readonly aiProgress = this.page.getByTestId('moderation-check-ai-progress');
    readonly aiAnswers = this.page.getByTestId('ai-locate-answer');

    // CodeMirror builds its own DOM, which cannot carry data-testid: its class names are the stable markers.
    readonly editor = this.textPane.locator('.cm-editor').last();
    readonly marks = this.textPane.locator('.cm-finding');
    readonly focusedMark = this.textPane.locator('.cm-finding-focused');
    readonly deletedChunks = this.textPane.locator('.cm-deletedChunk');

    mode(mode: SheetMode): Locator {
        return this.page.getByTestId(`toggle-${mode}`);
    }

    engine(engine: SheetEngine): Locator {
        return this.page.getByTestId(`toggle-${engine}`);
    }

    /** The radio inside an engine's toggle, which carries its checked state. */
    engineRadio(engine: SheetEngine): Locator {
        return this.engine(engine).getByRole('radio');
    }

    /** «+ В комментарий» on the n-th card, counting from 0. */
    addToComment(index: number): Locator {
        return this.findings.nth(index).getByTestId('moderation-check-add');
    }

    /** The quote on the n-th card, counting from 0, which shows the finding in the text. */
    showInText(index: number): Locator {
        return this.findings.nth(index).getByTestId('moderation-check-quote');
    }

    /** The Haiku or Luna button of the first AI card. */
    aiLocate(model: 'haiku' | 'luna'): Locator {
        return this.page.getByTestId(`ai-locate-${model}`).first();
    }

    /** The n-th fragment a model located, counting from 0, which shows it in the text. */
    aiFragment(index: number): Locator {
        return this.page.getByTestId('ai-locate-fragment').nth(index);
    }

    /** Open the text tab on a narrow screen. No-op on a wide one, where the text is always beside the decision. */
    async showText(): Promise<void> {
        if (await this.textTab.isVisible()) {
            await this.textTab.click();
        }
    }

    async connectAi(key: string): Promise<void> {
        await this.aiToggle.click();
        await this.aiKey.fill(key);
        await this.aiSave.click();
    }

    async waitForReady(): Promise<void> {
        await this.verdict.waitFor({ state: 'visible' });
        // The dialog scales in. Playwright scrolls only to a box that has stopped moving, so this returns once
        // the animation is over and whatever a test measures next is the final layout.
        await this.head.scrollIntoViewIfNeeded();
    }
}
