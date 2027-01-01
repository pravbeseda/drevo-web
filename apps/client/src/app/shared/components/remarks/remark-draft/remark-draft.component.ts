import { RemarkQuoteComponent } from '../remark-quote/remark-quote.component';
import { OpenDraft } from '../remarks.store';
import { ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';
import { ButtonComponent } from '@drevo-web/ui/button';
import { TextInputComponent } from '@drevo-web/ui/text-input';

/** The form of one draft. The draft itself is the store's: the form shows it and hands over what is typed. */
@Component({
    selector: 'app-remark-draft',
    imports: [ButtonComponent, RemarkQuoteComponent, TextInputComponent],
    templateUrl: './remark-draft.component.html',
    styleUrl: './remark-draft.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { '[class.focused]': 'isFocused()' },
})
export class RemarkDraftComponent {
    readonly draft = input.required<OpenDraft>();
    readonly canPublish = input.required<boolean>();
    /** Whether its words stand in the text on the screen, and a press on them leads there. */
    readonly canShow = input<boolean>(false);
    readonly isFocused = input<boolean>(false);

    readonly textChanged = output<string>();
    readonly shown = output();
    readonly published = output();
    readonly removed = output();

    private readonly field = viewChild.required(TextInputComponent);

    /** The words stand in no markup, as the caption of a picture. */
    protected readonly hasNoPlace = computed(() => {
        const { quote } = this.draft();
        return quote !== undefined && quote.place === undefined;
    });
    protected readonly isEmpty = computed(() => this.draft().text.trim().length === 0);

    focus(): void {
        this.field().focus();
    }
}
