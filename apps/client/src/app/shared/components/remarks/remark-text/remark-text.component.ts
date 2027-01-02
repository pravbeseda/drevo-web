import { RemarkSurface, TextMark } from './remark-surface';
import { DOCUMENT } from '@angular/common';
import {
    afterRenderEffect,
    ChangeDetectionStrategy,
    Component,
    inject,
    input,
    output,
    signal,
    untracked,
    ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RemarkQuote } from '@drevo-web/shared';
import { debounceTime, filter, fromEvent } from 'rxjs';

/** A selection changes with every letter the pointer or the finger passes. */
const SELECTION_SETTLED_MS = 200;

/**
 * The text as the remarks see it: marks on the words they are about, and the words a reviewer chooses for
 * a new one. It draws nothing of its own, but works on the text beside it through its surface. Its styles
 * are for the marks it puts there, hence no encapsulation.
 */
@Component({
    selector: 'app-remark-text',
    template: '',
    styleUrl: './remark-text.component.scss',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemarkTextComponent {
    readonly surface = input.required<RemarkSurface>();
    readonly marks = input.required<readonly TextMark[]>();
    /** The mark the reader looks at now, which is framed. */
    readonly focusedKey = input<string>();
    readonly canChoose = input.required<boolean>();

    /** The words chosen in the text, or undefined once they are let go. */
    readonly chosen = output<RemarkQuote | undefined>();
    readonly badgePressed = output<string>();

    private readonly document = inject(DOCUMENT);

    private readonly _markedKeys = signal<ReadonlySet<string>>(new Set());
    /** The marks whose words stand on the page. */
    readonly markedKeys = this._markedKeys.asReadonly();

    constructor() {
        afterRenderEffect(onCleanup => {
            const surface = this.surface();
            onCleanup(() => surface.clear());
        });
        afterRenderEffect(() => {
            const surface = this.surface();
            this._markedKeys.set(surface.paint(this.marks(), key => this.badgePressed.emit(key)));
            surface.frame(untracked(this.focusedKey));
        });
        afterRenderEffect(() => this.surface().frame(this.focusedKey()));

        fromEvent(this.document, 'selectionchange')
            .pipe(
                debounceTime(SELECTION_SETTLED_MS),
                filter(() => this.canChoose()),
                takeUntilDestroyed(),
            )
            .subscribe(() => this.chosen.emit(this.readSelection()));
    }

    /** Brings the words of a mark into the middle of the screen. */
    show(key: string): void {
        this.surface().show(key);
    }

    private readSelection(): RemarkQuote | undefined {
        const selection = this.document.getSelection();
        // Firefox selects several pieces at once, with Ctrl held.
        if (selection?.rangeCount !== 1 || selection.isCollapsed) {
            return undefined;
        }
        return this.surface().read(selection, selection.getRangeAt(0));
    }
}
