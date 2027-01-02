import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RemarkQuote } from '@drevo-web/shared';

/** What a remark is about: words of the text, or the whole edit. */
@Component({
    selector: 'app-remark-quote',
    templateUrl: './remark-quote.component.html',
    styleUrl: './remark-quote.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemarkQuoteComponent {
    readonly quote = input.required<RemarkQuote | undefined>();
    /** Whether the words stand in the text on the screen, and a press leads to them. */
    readonly canShow = input<boolean>(false);

    readonly shown = output();
}
