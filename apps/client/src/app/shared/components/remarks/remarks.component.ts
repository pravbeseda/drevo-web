import { RemarkCardComponent } from './remark-card/remark-card.component';
import { RemarkDraftComponent } from './remark-draft/remark-draft.component';
import { RemarksStore } from './remarks.store';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    input,
    OnInit,
    viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ApprovalStatus, PageKind } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { ScrollbarDirective } from '@drevo-web/ui/scrollbar';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { skip } from 'rxjs/operators';

/**
 * The remarks on the edit a version belongs to, and the reader's drafts of new ones.
 *
 * On trial: the version page loads it only for a reader who has turned `RemarksFlagService` on, and
 * builds it anew for every version, so that only `approved` changes.
 */
@Component({
    selector: 'app-remarks',
    imports: [ButtonComponent, RemarkCardComponent, RemarkDraftComponent, ScrollbarDirective, SpinnerComponent],
    providers: [RemarksStore],
    templateUrl: './remarks.component.html',
    styleUrl: './remarks.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemarksComponent implements OnInit {
    readonly kind = input.required<PageKind>();
    readonly versionId = input.required<number>();
    /** A decision on the version, which may be made on this very page, changes what may be done with the remarks. */
    readonly approved = input.required<ApprovalStatus>();

    protected readonly store = inject(RemarksStore);
    private readonly injector = inject(Injector);
    private readonly draftForms = viewChildren(RemarkDraftComponent);

    protected readonly countLabel = computed(() => {
        const count = this.store.list()?.remarks.length ?? 0;
        return count > 0 ? `Замечаний: ${count}` : 'Замечаний пока нет';
    });

    constructor() {
        toObservable(this.approved)
            .pipe(skip(1), takeUntilDestroyed())
            .subscribe(() => this.store.refresh());
    }

    ngOnInit(): void {
        this.store.open(this.kind(), this.versionId());
    }

    protected addDraft(): void {
        const id = this.store.addDraft();
        afterNextRender(
            () =>
                this.draftForms()
                    .find(form => form.draft().id === id)
                    ?.focus(),
            { injector: this.injector },
        );
    }
}
