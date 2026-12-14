import { AiKeyService } from '../../../services/ai-review/ai-key.service';
import { AiReviewService } from '../../../services/ai-review/ai-review.service';
import { ArticleService } from '../../../services/articles/article.service';
import { CheckReport, CheckReportItem } from '../../models/check-report.model';
import { VersionForModeration } from '../../models/version-for-moderation.model';
import { ArticleModerationPanelComponent } from '../article-moderation-panel/article-moderation-panel.component';
import { CmDiffEditorComponent } from '../cm-diff-editor/cm-diff-editor.component';
import { ReviewBlockComponent } from '../review-block/review-block.component';
import { createReviewBlockStubs } from '../review-block/review-block.testing';
import { VersionPairComponent } from '../version-pair/version-pair.component';
import { HttpErrorResponse } from '@angular/common/http';
import { createComponentFactory, mockProvider, Spectator, SpyObject } from '@ngneat/spectator/jest';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { NotificationService, StorageService, WINDOW } from '@drevo-web/core';
import { ApprovalStatus, ArticleVersion, ModerationResult, VersionForDiff, PageKind } from '@drevo-web/shared';
import { DiffMatchPatchEngine, JsDiffEngine } from '@drevo-web/shared/diff';
import { MODAL_DATA } from '@drevo-web/ui/modal';
import { provideRouter, Router } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { ModerationSheetComponent } from './moderation-sheet.component';

const version: VersionForModeration = {
    articleId: 1,
    versionId: 200,
    title: 'Сергий',
    author: 'ivan_p',
    date: new Date('2026-10-24T14:05:00'),
    approved: ApprovalStatus.Pending,
    comment: '',
};

function diffVersion(versionId: number, content: string): VersionForDiff {
    return { ...version, versionId, content, info: '' };
}

function articleVersion(content: string): ArticleVersion {
    return { ...diffVersion(200, content), redirect: false, new: true, topics: [] };
}

function item(from: number, isChanged: boolean): CheckReportItem {
    return {
        from,
        to: from + 3,
        message: 'Сообщение',
        ruleId: 'repeated-word',
        category: 'spelling',
        level: 'serious',
        fragment: 'и и',
        line: 1,
        isChanged,
        contextBefore: '',
        contextAfter: '',
    };
}

const changedItem = item(0, true);
const unchangedItem = item(10, false);
const aiItem: CheckReportItem = {
    ...item(20, true),
    to: 40,
    ruleId: 'ai-grammar',
    category: 'grammar',
    level: 'fix',
    probability: 0.9,
};
const report: CheckReport = {
    scope: 'full',
    items: [changedItem, unchangedItem],
    verdict: 'serious',
    counts: { serious: 2, fix: 0, hint: 0 },
};

describe('ModerationSheetComponent', () => {
    let spectator: Spectator<ModerationSheetComponent>;
    let articleService: SpyObject<ArticleService>;
    const close = jest.fn();
    const twoVersions = (): Observable<unknown> =>
        of({ current: diffVersion(200, 'новый текст'), previous: diffVersion(199, 'старый текст') });

    const createComponent = createComponentFactory({
        component: ModerationSheetComponent,
        providers: [
            mockLoggerProvider(),
            mockProvider(NotificationService),
            mockProvider(AiKeyService, { key: () => undefined }),
            mockProvider(AiReviewService),
            provideRouter([{ path: '**', children: [] }]),
            ...createReviewBlockStubs().providers,
        ],
        detectChanges: false,
    });

    const panel = (): ArticleModerationPanelComponent | null => spectator.query(ArticleModerationPanelComponent);
    const editor = (): CmDiffEditorComponent | null => spectator.query(CmDiffEditorComponent);
    const head = (): VersionPairComponent | null => spectator.query(VersionPairComponent);
    const reviews = (): ReviewBlockComponent | null => spectator.query(ReviewBlockComponent);
    const firstVersion = (): Observable<unknown> =>
        throwError(() => new HttpErrorResponse({ error: { errorCode: 'NO_PREVIOUS_VERSION' }, status: 404 }));

    function create(
        options: {
            pairs?: Observable<unknown>;
            version?: Observable<unknown>;
            narrow?: boolean;
            storedEngine?: string;
            kind?: PageKind;
        } = {},
    ): void {
        spectator = createComponent({
            providers: [
                mockProvider(StorageService, { getString: jest.fn(() => options.storedEngine) }),
                { provide: MODAL_DATA, useValue: { data: { version, kind: options.kind ?? 'articles' }, close } },
                mockProvider(ArticleService, {
                    getVersionPairs: jest.fn(() => options.pairs ?? twoVersions()),
                    getArticleVersion: jest.fn(() => options.version ?? of(articleVersion(''))),
                }),
                {
                    provide: WINDOW,
                    useValue: {
                        matchMedia: () => ({
                            matches: options.narrow ?? false,
                            addEventListener: jest.fn(),
                            removeEventListener: jest.fn(),
                        }),
                    },
                },
            ],
        });
        articleService = spectator.inject(ArticleService);
    }

    beforeEach(() => close.mockReset());

    it('should load the texts of the version and hand them to the editor and the panel', () => {
        create();
        spectator.detectChanges();

        expect(articleService.getVersionPairs).toHaveBeenCalledWith(200, undefined, 'articles');
        expect(panel()?.version()).toBe(version);
        expect(panel()?.texts()).toEqual({ current: 'новый текст', previous: 'старый текст' });
        expect(editor()?.oldText()).toBe('старый текст');
        expect(editor()?.newText()).toBe('новый текст');
        expect(editor()?.mode()).toBe('unified');
    });

    describe('head', () => {
        it('should name the page above the versions', () => {
            create();
            spectator.detectChanges();

            expect(spectator.query('[data-testid="moderation-sheet-title"]')).toHaveText('Сергий');
        });

        it('should show the version against the one it is compared with, each opening in a new tab', () => {
            create();
            spectator.detectChanges();

            expect(head()?.current()).toBe(version);
            expect(head()?.previous()).toEqual(diffVersion(199, 'старый текст'));
            expect(head()?.kind()).toBe('articles');
            expect(head()?.newTab()).toBe(true);
        });

        it('should show the version alone until the one before it has loaded', () => {
            create({ pairs: NEVER });
            spectator.detectChanges();

            expect(head()?.current()).toBe(version);
            expect(head()?.previous()).toBeUndefined();
        });

        it('should show a first version alone', () => {
            create({ pairs: firstVersion(), version: of(articleVersion('первый текст')) });
            spectator.detectChanges();

            expect(head()?.current()).toBe(version);
            expect(head()?.previous()).toBeUndefined();
        });

        it('should link a news version to the news page', () => {
            create({ kind: 'news' });
            spectator.detectChanges();

            expect(head()?.kind()).toBe('news');
        });
    });

    describe('reviews', () => {
        it('should show the reviews of the version', () => {
            create();
            spectator.detectChanges();

            expect(reviews()?.versionId()).toBe(200);
            expect(reviews()?.author()).toBe('ivan_p');
            expect(reviews()?.approved()).toBe(ApprovalStatus.Pending);
            expect(reviews()?.type()).toBe('article');
        });

        it('should keep them collapsed until asked for, so they leave the room to the text', () => {
            create();
            spectator.detectChanges();

            expect(reviews()?.collapsible()).toBe(true);
        });

        it('should read the reviews of a news version as news', () => {
            create({ kind: 'news' });
            spectator.detectChanges();

            expect(reviews()?.type()).toBe('news');
        });

        it('should show them without waiting for the text', () => {
            create({ pairs: NEVER });
            spectator.detectChanges();

            expect(reviews()).not.toBeNull();
        });
    });

    it('should read and moderate a news version as news', () => {
        create({ kind: 'news' });
        spectator.detectChanges();

        expect(articleService.getVersionPairs).toHaveBeenCalledWith(200, undefined, 'news');
        expect(panel()?.kind()).toBe('news');
    });

    it('should show a first version as source, with no diff modes', () => {
        create({
            pairs: firstVersion(),
            version: of(articleVersion('первый текст')),
        });
        spectator.detectChanges();

        expect(articleService.getArticleVersion).toHaveBeenCalledWith(200, 'articles');
        expect(panel()?.texts()).toEqual({ current: 'первый текст', previous: undefined });
        expect(editor()?.mode()).toBe('source');
        expect(spectator.query('[data-testid="toggle-unified"]')).toBeNull();
    });

    it('should normalise CRLF line endings of a first version, as the diff endpoint does', () => {
        create({
            pairs: firstVersion(),
            version: of(articleVersion('первая строка\r\nвторая строка')),
        });
        spectator.detectChanges();

        expect(panel()?.texts()?.current).toBe('первая строка\nвторая строка');
    });

    it('should report a failed load and still let the moderator decide', () => {
        create({ pairs: throwError(() => new HttpErrorResponse({ status: 500 })) });
        spectator.detectChanges();

        expect(spectator.query('[data-testid="moderation-sheet-error"]')).toHaveText(
            'Не удалось загрузить текст версии',
        );
        expect(editor()).toBeNull();
        expect(panel()?.texts()).toBeUndefined();
    });

    it('should switch the editor between the three modes', () => {
        create();
        spectator.detectChanges();

        spectator.click('[data-testid="toggle-side-by-side"]');
        expect(editor()?.mode()).toBe('side-by-side');

        spectator.click('[data-testid="toggle-source"]');
        expect(editor()?.mode()).toBe('source');
    });

    describe('diff engine', () => {
        it("should draw CodeMirror's own diff by default and offer the other engines", () => {
            create();
            spectator.detectChanges();

            expect(editor()?.engine()).toBeUndefined();
            expect(spectator.query('[data-testid="toggle-js-diff"]')).toExist();
            expect(spectator.query('[data-testid="toggle-diff-match-patch"]')).toExist();
        });

        it('should switch the engine and remember the choice', () => {
            create();
            spectator.detectChanges();

            spectator.click('[data-testid="toggle-js-diff"]');

            expect(editor()?.engine()).toBeInstanceOf(JsDiffEngine);
            expect(spectator.inject(StorageService).setString).toHaveBeenCalledWith(
                'moderation-diff-engine',
                'js-diff',
            );
        });

        it('should open with the remembered engine', () => {
            create({ storedEngine: 'diff-match-patch' });
            spectator.detectChanges();

            expect(editor()?.engine()).toBeInstanceOf(DiffMatchPatchEngine);
        });

        it("should fall back to CodeMirror's diff for an unknown remembered engine", () => {
            create({ storedEngine: 'removed-engine' });
            spectator.detectChanges();

            expect(editor()?.engine()).toBeUndefined();
        });

        it('should offer no engines for the source, which has no diff', () => {
            create();
            spectator.detectChanges();

            spectator.click('[data-testid="toggle-source"]');

            expect(spectator.query('[data-testid="toggle-js-diff"]')).toBeNull();
        });
    });

    it('should mark the findings of the latest report', () => {
        create();
        spectator.detectChanges();

        spectator.triggerEventHandler(ArticleModerationPanelComponent, 'reportChanged', report);
        spectator.detectChanges();

        expect(editor()?.marks()).toEqual(report.items);
    });

    describe('with an AI card, which covers its whole line', () => {
        beforeEach(() => {
            create();
            spectator.detectChanges();
            spectator.triggerEventHandler(ArticleModerationPanelComponent, 'reportChanged', {
                ...report,
                items: [...report.items, aiItem],
            });
            spectator.detectChanges();
        });

        it('should not mark it', () => {
            expect(editor()?.marks()).toEqual(report.items);
        });

        it('should only scroll to it when it is shown in the text', () => {
            spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', aiItem);
            spectator.detectChanges();

            expect(editor()?.focused()).toEqual({ from: aiItem.from, to: aiItem.from });
        });

        it('should highlight a quote located in it', () => {
            const quote = { ...aiItem, from: 25, to: 30 };
            spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', quote);
            spectator.detectChanges();

            expect(editor()?.focused()).toBe(quote);
        });

        it('should highlight a located quote that spans the whole line, as it is not the card itself', () => {
            const quote = { ...aiItem, fragment: 'вся строка' };
            spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', quote);
            spectator.detectChanges();

            expect(editor()?.focused()).toBe(quote);
        });
    });

    it('should focus a selected finding and keep the unchanged lines collapsed for a changed one', () => {
        create();
        spectator.detectChanges();

        spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', changedItem);
        spectator.detectChanges();

        expect(editor()?.focused()).toBe(changedItem);
        expect(editor()?.collapseUnchanged()).toBe(true);
    });

    // The report flags lines by CodeMirror's diff, while another engine may collapse a line it calls changed.
    it("should expand the unchanged lines to show a finding among them, by the drawn diff and not the report's flag", () => {
        create({
            pairs: of({
                current: diffVersion(200, 'новый текст\nобщая строка'),
                previous: diffVersion(199, 'старый текст\nобщая строка'),
            }),
        });
        spectator.detectChanges();

        spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', {
            ...changedItem,
            line: 2,
        });
        spectator.detectChanges();

        expect(editor()?.collapseUnchanged()).toBe(false);
    });

    it('should close with the result of the decision', () => {
        const result: ModerationResult = {
            versionId: 200,
            articleId: 1,
            approved: ApprovalStatus.Approved,
            comment: '',
        };
        create();
        spectator.detectChanges();

        spectator.triggerEventHandler(ArticleModerationPanelComponent, 'moderated', result);

        expect(close).toHaveBeenCalledWith(result);
    });

    it('should close without a result', () => {
        create();
        spectator.detectChanges();

        spectator.click('[data-testid="moderation-sheet-close"]');

        expect(close).toHaveBeenCalledWith();
    });

    it('should close once the router leaves the page under it, as a link in a user profile opened from it does', async () => {
        create();
        spectator.detectChanges();

        await spectator.inject(Router).navigateByUrl('/users/nikolaya');

        expect(close).toHaveBeenCalledWith();
    });

    describe('on a wide screen', () => {
        it('should show the text and the decision side by side, without tabs', () => {
            create();
            spectator.detectChanges();

            expect(spectator.query('[data-testid="moderation-sheet-tabs"]')).toBeNull();
            expect(spectator.query('[data-testid="moderation-sheet-text"]')).not.toHaveClass(
                'moderation-sheet-pane--hidden',
            );
            expect(spectator.query('[data-testid="moderation-sheet-decision"]')).not.toHaveClass(
                'moderation-sheet-pane--hidden',
            );
        });
    });

    describe('on a narrow screen', () => {
        beforeEach(() => {
            create({ narrow: true });
            spectator.detectChanges();
        });

        it('should open on the decision tab and offer no two-column mode', () => {
            expect(spectator.query('[data-testid="moderation-sheet-text"]')).toHaveClass(
                'moderation-sheet-pane--hidden',
            );
            expect(spectator.query('[data-testid="toggle-side-by-side"]')).toBeNull();
        });

        it('should switch to the text when a finding is shown in it, and back', () => {
            spectator.triggerEventHandler(ArticleModerationPanelComponent, 'findingSelected', changedItem);
            spectator.detectChanges();

            expect(spectator.query('[data-testid="moderation-sheet-text"]')).not.toHaveClass(
                'moderation-sheet-pane--hidden',
            );
            expect(spectator.query('[data-testid="moderation-sheet-decision"]')).toHaveClass(
                'moderation-sheet-pane--hidden',
            );

            spectator.click('[data-testid="moderation-sheet-tab-decision"]');

            expect(spectator.query('[data-testid="moderation-sheet-decision"]')).not.toHaveClass(
                'moderation-sheet-pane--hidden',
            );
        });
    });
});
