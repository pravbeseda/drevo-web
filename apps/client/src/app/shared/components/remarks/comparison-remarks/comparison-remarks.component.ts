import type { CmPanes } from '../../cm-diff-editor/cm-diff-editor.component';
import type { DiffViewComponent } from '../../diff-view/diff-view.component';
import { CmSurface } from '../remark-text/cm-surface';
import { ComparedTexts } from '../remark-text/compared-places';
import { DiffSurface } from '../remark-text/diff-surface';
import { RemarkSurface } from '../remark-text/remark-surface';
import { RemarksComponent } from '../remarks.component';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { ApprovalStatus, PageKind } from '@drevo-web/shared';

/** What draws the compared texts: the editors of CodeMirror, or the view that draws them as HTML. */
export type ComparisonView = CmPanes | DiffViewComponent;

/** The remarks on the newer of two compared versions, marked in both texts. */
@Component({
    selector: 'app-comparison-remarks',
    imports: [RemarksComponent],
    templateUrl: './comparison-remarks.component.html',
    styleUrl: './comparison-remarks.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonRemarksComponent {
    readonly kind = input.required<PageKind>();
    readonly approved = input.required<ApprovalStatus>();
    readonly texts = input.required<ComparedTexts>();
    /** Absent until the texts are drawn, and for a moment as one view gives way to another. */
    readonly view = input<ComparisonView>();

    /** The one before stays while there is no view: without a surface the list would go, and be read again. */
    protected readonly surface = linkedSignal<RemarkSurface | undefined, RemarkSurface | undefined>({
        source: computed(() => {
            const view = this.view();
            return view && createSurface(view, this.texts());
        }),
        computation: (surface, previous) => surface ?? previous?.value,
    });

    protected readonly isByTwoTexts = computed(() => {
        const view = this.view();
        return view !== undefined && isEditors(view) && view.older !== undefined;
    });
}

function createSurface(view: ComparisonView, texts: ComparedTexts): RemarkSurface {
    return isEditors(view) ? new CmSurface(view, texts) : new DiffSurface(view, texts);
}

function isEditors(view: ComparisonView): view is CmPanes {
    return 'newer' in view;
}
