import { ArticleService } from '../../../services/articles/article.service';
import { findChangedLines, isAiFinding } from '../../helpers/check-report';
import { closeOnNavigation } from '../../helpers/close-on-navigation';
import { cmDiffConfig } from '../../helpers/cm-diff-config';
import { CheckReport, CheckReportItem, VersionTexts } from '../../models/check-report.model';
import { VersionForModeration } from '../../models/version-for-moderation.model';
import { ArticleModerationPanelComponent } from '../article-moderation-panel/article-moderation-panel.component';
import { CmDiffEditorComponent, CmDiffMode, CmMark } from '../cm-diff-editor/cm-diff-editor.component';
import { ReviewBlockComponent } from '../review-block/review-block.component';
import { VersionPairComponent } from '../version-pair/version-pair.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { LoggerService, StorageService, WINDOW, readApiErrorBody } from '@drevo-web/core';
import { ModerationResult, PageKind, REVIEW_TARGET, VersionForDiff } from '@drevo-web/shared';
import { DIFF_ENGINES } from '@drevo-web/shared/diff';
import { ButtonToggleGroupComponent, ButtonToggleOption } from '@drevo-web/ui/button-toggle-group';
import { BREAKPOINT_DESKTOP } from '@drevo-web/ui/constants';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { Observable, catchError, map, throwError } from 'rxjs';

export interface ModerationSheetData {
    readonly version: VersionForModeration;
    readonly kind: PageKind;
}

type SheetTab = 'decision' | 'text';

interface LoadedVersion {
    readonly texts: VersionTexts;
    /** The version the texts are compared with; a first version has none. */
    readonly previous?: VersionForDiff;
}

const MODE_OPTIONS: Readonly<Record<CmDiffMode, ButtonToggleOption>> = {
    unified: { value: 'unified', label: '1 колонка' },
    'side-by-side': { value: 'side-by-side', label: '2 колонки' },
    source: { value: 'source', label: 'Исходник' },
};

function isCmDiffMode(value: string | number): value is CmDiffMode {
    return value in MODE_OPTIONS;
}

const ENGINE_STORAGE_KEY = 'moderation-diff-engine';
const CODEMIRROR_ENGINE = 'codemirror';
const ENGINE_OPTIONS: readonly ButtonToggleOption[] = [
    { value: CODEMIRROR_ENGINE, label: 'CodeMirror' },
    ...DIFF_ENGINES.map(({ id, label }) => ({ value: id, label })),
];

function isEngineId(value: string | number): value is string {
    return ENGINE_OPTIONS.some(option => option.value === value);
}

function isNoPreviousVersion(err: unknown): boolean {
    return err instanceof HttpErrorResponse && readApiErrorBody(err)?.errorCode === 'NO_PREVIOUS_VERSION';
}

/** Moderation of one version: its text in CodeMirror beside the decision, or as two tabs on a narrow screen. */
@Component({
    selector: 'app-moderation-sheet',
    imports: [
        ArticleModerationPanelComponent,
        ButtonToggleGroupComponent,
        CmDiffEditorComponent,
        FormsModule,
        IconButtonComponent,
        ReviewBlockComponent,
        VersionPairComponent,
    ],
    templateUrl: './moderation-sheet.component.html',
    styleUrl: './moderation-sheet.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModerationSheetComponent {
    private readonly modal = inject<ModalData<ModerationSheetData, ModerationResult>>(MODAL_DATA);
    private readonly articleService = inject(ArticleService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly window = inject(WINDOW);
    private readonly storage = inject(StorageService);
    private readonly logger = inject(LoggerService).withContext('ModerationSheetComponent');

    readonly version = this.modal.data.version;
    readonly kind = this.modal.data.kind;
    readonly reviewTarget = REVIEW_TARGET[this.kind];

    private readonly _texts = signal<VersionTexts | undefined>(undefined);
    readonly texts = this._texts.asReadonly();

    private readonly _previous = signal<VersionForDiff | undefined>(undefined);
    readonly previous = this._previous.asReadonly();

    private readonly _loadFailed = signal(false);
    readonly loadFailed = this._loadFailed.asReadonly();

    private readonly _mode = signal<CmDiffMode>('unified');
    readonly mode = this._mode.asReadonly();

    readonly engineOptions = ENGINE_OPTIONS;
    private readonly _engineId = signal(this.storedEngineId());
    readonly engineId = this._engineId.asReadonly();
    readonly engine = computed(() => DIFF_ENGINES.find(entry => entry.id === this._engineId())?.engine);

    // The report counts changes by CodeMirror's diff; what is collapsed follows the diff drawn.
    private readonly drawnChangedLines = computed(() => {
        const texts = this._texts();
        if (texts?.previous === undefined) return undefined;
        return findChangedLines(texts.previous, texts.current, cmDiffConfig(this.engine()));
    });

    private readonly _report = signal<CheckReport | undefined>(undefined);
    // An AI card covers its whole line, so only a quote located in it is worth marking.
    readonly marks = computed(
        (): readonly CheckReportItem[] => this._report()?.items.filter(item => !isAiFinding(item)) ?? [],
    );

    private readonly _focused = signal<CheckReportItem | undefined>(undefined);
    readonly focused = computed((): CmMark | undefined => {
        const focused = this._focused();
        if (!focused) return undefined;
        // A card is the report's own item; a quote located in it is a new one, even when it spans the whole line.
        const isAiCard = isAiFinding(focused) && !!this._report()?.items.includes(focused);
        // An empty range scrolls to the card's line without marking it.
        return isAiCard ? { from: focused.from, to: focused.from } : focused;
    });

    // Unchanged lines stay collapsed until a finding among them is shown.
    private readonly _showUnchanged = signal(false);
    readonly collapseUnchanged = computed(() => !this._showUnchanged());

    private readonly _tab = signal<SheetTab>('decision');
    readonly tab = this._tab.asReadonly();

    private readonly _isNarrow = signal(false);
    readonly isNarrow = this._isNarrow.asReadonly();

    readonly modeOptions = computed((): readonly ButtonToggleOption[] => {
        if (this._texts()?.previous === undefined) return [MODE_OPTIONS.source];
        return this._isNarrow()
            ? [MODE_OPTIONS.unified, MODE_OPTIONS.source]
            : [MODE_OPTIONS.unified, MODE_OPTIONS['side-by-side'], MODE_OPTIONS.source];
    });

    constructor() {
        this.watchWidth();
        this.loadVersion(this.version.versionId);
        closeOnNavigation(() => this.close());
    }

    setMode(value: string | number): void {
        if (!isCmDiffMode(value)) return;
        this._mode.set(value);
        this.logger.info('Sheet: mode changed', { mode: value });
    }

    setEngine(value: string | number): void {
        if (!isEngineId(value)) return;
        this._engineId.set(value);
        this.storage.setString(ENGINE_STORAGE_KEY, value);
        this.logger.info('Sheet: diff engine changed', { engine: value });
    }

    selectTab(tab: SheetTab): void {
        this._tab.set(tab);
    }

    onReport(report: CheckReport): void {
        this._report.set(report);
        // shortcut: an AI answer arriving after a click on a card's quote drops the focus too; keep it once the editor scrolls only on a new focus.
        this._focused.set(undefined);
    }

    showFinding(item: CheckReportItem): void {
        this._focused.set(item);
        const changedLines = this.drawnChangedLines();
        if (changedLines && !changedLines.has(item.line)) this._showUnchanged.set(true);
        this._tab.set('text');
        this.logger.info('Sheet: finding shown', { ruleId: item.ruleId, line: item.line });
    }

    onModerated(result: ModerationResult): void {
        this.modal.close(result);
    }

    close(): void {
        this.modal.close();
    }

    private storedEngineId(): string {
        const stored = this.storage.getString(ENGINE_STORAGE_KEY);
        return stored !== undefined && isEngineId(stored) ? stored : CODEMIRROR_ENGINE;
    }

    private watchWidth(): void {
        // The sheet opens on a click, so there is always a window; the guard is for the token's type.
        const query = this.window?.matchMedia(`(max-width: ${BREAKPOINT_DESKTOP - 1}px)`);
        if (!query) return;
        const apply = (narrow: boolean): void => {
            this._isNarrow.set(narrow);
            if (narrow && this._mode() === 'side-by-side') this._mode.set('unified');
        };
        const onChange = (event: MediaQueryListEvent): void => apply(event.matches);

        apply(query.matches);
        query.addEventListener('change', onChange);
        this.destroyRef.onDestroy(() => query.removeEventListener('change', onChange));
    }

    private loadVersion(versionId: number): void {
        this.fetchVersion(versionId)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: ({ texts, previous }) => {
                    this._texts.set(texts);
                    this._previous.set(previous);
                    if (previous === undefined) this._mode.set('source');
                    this.logger.info('Sheet: texts loaded', { versionId, firstVersion: previous === undefined });
                },
                error: (err: unknown) => {
                    this._loadFailed.set(true);
                    this.logger.error('Sheet: failed to load the texts', err);
                },
            });
    }

    private fetchVersion(versionId: number): Observable<LoadedVersion> {
        return this.articleService.getVersionPairs(versionId, undefined, this.kind).pipe(
            map(({ current, previous }) => ({
                texts: { current: current.content, previous: previous.content },
                previous,
            })),
            catchError((err: unknown) =>
                isNoPreviousVersion(err)
                    ? this.articleService
                          .getArticleVersion(versionId, this.kind)
                          // Unlike versionpairs, the version endpoint returns the content raw, and CodeMirror
                          // reads CRLF as one character: the finding offsets would drift a line at a time.
                          .pipe(
                              map(version => ({
                                  texts: { current: version.content.replace(/\r\n/gu, '\n'), previous: undefined },
                              })),
                          )
                    : throwError(() => err),
            ),
        );
    }
}
