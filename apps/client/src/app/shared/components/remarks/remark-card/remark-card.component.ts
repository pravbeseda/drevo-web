import { CommentTextComponent } from '../../comment-text/comment-text.component';
import { UserLinkComponent } from '../../user-link/user-link.component';
import { RemarkQuoteComponent } from '../remark-quote/remark-quote.component';
import { RequestState } from '../remarks.store';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Remark } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { FormatDatePipe } from '@drevo-web/ui/format-date';

/** Where the words of a remark can be seen. */
export interface RemarkLink {
    readonly url: string;
    readonly label: string;
}

/** One published remark, and the question before it is deleted. */
@Component({
    selector: 'app-remark-card',
    imports: [
        ButtonComponent,
        CommentTextComponent,
        FormatDatePipe,
        RemarkQuoteComponent,
        RouterLink,
        UserLinkComponent,
    ],
    templateUrl: './remark-card.component.html',
    styleUrl: './remark-card.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        // Takes the focus when a badge in the text leads here.
        tabindex: '-1',
        '[class.focused]': 'isFocused()',
        '[class.can-show]': 'canShow()',
        '(click)': 'onClick($event)',
    },
})
export class RemarkCardComponent {
    readonly remark = input.required<Remark>();
    /** How the deletion the reader has confirmed goes. */
    readonly deletion = input<RequestState>();

    /** Whether its words stand in the text on the screen: the card then leads to them, and its quote does by the keyboard. */
    readonly canShow = input<boolean>(false);
    readonly isFocused = input<boolean>(false);
    /** The page that shows its words, where the text on the screen does not. */
    readonly elsewhere = input<RemarkLink>();

    readonly shown = output();
    readonly deleteConfirmed = output();

    private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly document = inject(DOCUMENT);

    protected readonly canDelete = computed(() => this.remark().allowed.includes('delete'));
    protected readonly isDeleting = computed(() => this.deletion()?.isSending ?? false);
    protected readonly isAsking = signal(false);

    bringUp(): void {
        this.element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this.element.focus({ preventScroll: true });
    }

    /** A press on a button or a link of the card is not for the card, and neither is the end of a selection. */
    protected onClick({ target }: MouseEvent): void {
        const isSelecting = this.document.getSelection()?.isCollapsed === false;
        if (this.canShow() && !isSelecting && !(target as Element).closest('a, button')) {
            this.shown.emit();
        }
    }
}
