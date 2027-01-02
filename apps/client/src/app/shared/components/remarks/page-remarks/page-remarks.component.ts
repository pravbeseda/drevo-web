import { PageSurface } from '../remark-text/page-surface';
import { RemarksComponent } from '../remarks.component';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ApprovalStatus, PageKind } from '@drevo-web/shared';

/** The remarks beside the formatted text of a version. */
@Component({
    selector: 'app-page-remarks',
    imports: [RemarksComponent],
    templateUrl: './page-remarks.component.html',
    styleUrl: './page-remarks.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageRemarksComponent {
    readonly kind = input.required<PageKind>();
    readonly versionId = input.required<number>();
    readonly approved = input.required<ApprovalStatus>();
    /** The markup the text was formatted from. */
    readonly markup = input.required<string>();
    /** The element that holds the formatted text. */
    readonly text = input.required<HTMLElement>();

    protected readonly surface = computed(() => new PageSurface(this.text(), this.markup(), this.versionId()));
}
