import { CommentTextComponent } from '../../comment-text/comment-text.component';
import { UserLinkComponent } from '../../user-link/user-link.component';
import { RemarkQuoteComponent } from '../remark-quote/remark-quote.component';
import { RequestState } from '../remarks.store';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { Remark } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { FormatDatePipe } from '@drevo-web/ui/format-date';

/** One published remark, and the question before it is deleted. */
@Component({
    selector: 'app-remark-card',
    imports: [ButtonComponent, CommentTextComponent, FormatDatePipe, RemarkQuoteComponent, UserLinkComponent],
    templateUrl: './remark-card.component.html',
    styleUrl: './remark-card.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemarkCardComponent {
    readonly remark = input.required<Remark>();
    /** How the deletion the reader has confirmed goes. */
    readonly deletion = input<RequestState>();

    readonly deleteConfirmed = output();

    protected readonly canDelete = computed(() => this.remark().allowed.includes('delete'));
    protected readonly isDeleting = computed(() => this.deletion()?.isSending ?? false);
    protected readonly isAsking = signal(false);
}
