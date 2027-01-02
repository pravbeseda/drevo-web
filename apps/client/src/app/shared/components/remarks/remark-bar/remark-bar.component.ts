import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '@drevo-web/ui/button';

/**
 * The line at the bottom of the window: the words just chosen, or what a remark says after a jump to
 * its words. Not beside the words: on a phone the system's own menu covers the spot above them.
 */
@Component({
    selector: 'app-remark-bar',
    imports: [ButtonComponent],
    templateUrl: './remark-bar.component.html',
    styleUrl: './remark-bar.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { role: 'status' },
})
export class RemarkBarComponent {
    /** The words chosen in the text. */
    readonly words = input<string>();
    /** What the remark jumped to says. */
    readonly shown = input<string>();

    readonly written = output();
    readonly cancelled = output();
    readonly cardRequested = output();
}
