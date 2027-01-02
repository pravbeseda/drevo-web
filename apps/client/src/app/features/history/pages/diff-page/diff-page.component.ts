import { CmDiffViewComponent } from '../../../../shared/components/cm-diff-view/cm-diff-view.component';
import { DiffViewComponent } from '../../../../shared/components/diff-view/diff-view.component';
import { ModerationSidebarActionComponent } from '../../../../shared/components/moderation-sidebar-action/moderation-sidebar-action.component';
import { ReviewBlockComponent } from '../../../../shared/components/review-block/review-block.component';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { VersionPairComponent } from '../../../../shared/components/version-pair/version-pair.component';
import { loadRemarks } from '../../../../shared/helpers/load-remarks';
import { DiffPageDataService } from '../../services/diff-page-data.service';
import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { LoggerService, StorageService } from '@drevo-web/core';
import { validateWikiContent, ValidationResult } from '@drevo-web/editor';
import { ApprovalStatus, ModerationResult, REVIEW_TARGET, SidebarActionPriority } from '@drevo-web/shared';

type DiffViewType = 'cm' | 'jsdiff';

const STORAGE_KEY = 'diff-view-type';
const VALID_TYPES: readonly DiffViewType[] = ['cm', 'jsdiff'];

@Component({
    selector: 'app-diff-page',
    imports: [
        CmDiffViewComponent,
        DiffViewComponent,
        ModerationSidebarActionComponent,
        NgComponentOutlet,
        ReviewBlockComponent,
        SidebarActionComponent,
        VersionPairComponent,
    ],
    templateUrl: './diff-page.component.html',
    styleUrl: './diff-page.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.with-remarks]': '!!remarks()',
        '[class.two-texts]': 'isByTwoTexts()',
    },
})
export class DiffPageComponent {
    readonly data = inject(DiffPageDataService);

    private readonly logger = inject(LoggerService).withContext('DiffPageComponent');
    private readonly storage = inject(StorageService);

    readonly kind = this.data.kind;
    readonly reviewTarget = computed(() => REVIEW_TARGET[this.kind()]);

    readonly isModerationEnabled = computed(() => {
        const pairs = this.data.versionPairs();
        if (!pairs) return false;
        return pairs.previous.approved === ApprovalStatus.Approved;
    });

    readonly moderationPriority = computed<SidebarActionPriority>(() => {
        const pairs = this.data.versionPairs();
        return this.isModerationEnabled() && pairs?.current.approved === ApprovalStatus.Pending
            ? 'primary'
            : 'secondary';
    });

    readonly validationResult = computed<ValidationResult>(() => {
        const content = this.data.versionPairs()?.current.content;
        if (!content) return { errors: 0, warnings: 0 };
        const problems = validateWikiContent(content);
        return {
            errors: problems.filter(p => p.severity === 'error').length,
            warnings: problems.filter(p => p.severity === 'warning').length,
        };
    });

    private readonly _diffType = signal<DiffViewType>(this.loadDiffType());
    readonly diffType = this._diffType.asReadonly();

    private readonly cmView = viewChild(CmDiffViewComponent);
    private readonly htmlView = viewChild(DiffViewComponent);

    /** The remarks on the edit; their code is loaded only for a reader who has turned them on. */
    readonly remarks = loadRemarks(
        async () =>
            (await import('../../../../shared/components/remarks/comparison-remarks/comparison-remarks.component'))
                .ComparisonRemarksComponent,
    );
    readonly comparedTexts = computed(() => {
        const pairs = this.data.versionPairs();
        return (
            pairs && {
                older: { versionId: pairs.previous.versionId, text: pairs.previous.content },
                newer: { versionId: pairs.current.versionId, text: pairs.current.content },
            }
        );
    });
    /** What the remarks are marked in, once it has drawn the texts. */
    readonly comparisonView = computed(() => {
        const htmlView = this.htmlView();
        return this.cmView()?.panes() ?? (htmlView?.hasTexts() ? htmlView : undefined);
    });
    readonly isByTwoTexts = computed(() => this.cmView()?.panes()?.older !== undefined);

    onModerated(result: ModerationResult): void {
        this.data.updateCurrentApproval(result.approved, result.comment);
        this.logger.info('Version moderated', { versionId: result.versionId, approved: result.approved });
    }

    toggleDiffType(): void {
        const newType: DiffViewType = this._diffType() === 'cm' ? 'jsdiff' : 'cm';
        this._diffType.set(newType);
        this.storage.setString(STORAGE_KEY, newType);
        this.logger.info('Diff view type changed', { type: newType });
    }

    private loadDiffType(): DiffViewType {
        const stored = this.storage.getString(STORAGE_KEY);
        return stored && VALID_TYPES.includes(stored as DiffViewType) ? (stored as DiffViewType) : 'cm';
    }
}
