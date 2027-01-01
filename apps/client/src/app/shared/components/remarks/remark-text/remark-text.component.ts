import { clearMarks, findMarks, MarkLook, paintMark } from './page-marks';
import { rangeInPage, readPageText } from './page-text';
import { DOCUMENT } from '@angular/common';
import {
    afterRenderEffect,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    inject,
    input,
    output,
    signal,
    untracked,
    ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RemarkQuote } from '@drevo-web/shared';
import { joinPlaces, PlaceMap, TextRange } from '@drevo-web/shared/places';
import { debounceTime, filter, fromEvent } from 'rxjs';

const FOCUSED_CLASS = 'remark-mark--focused';
/** A selection changes with every letter the pointer or the finger passes. */
const SELECTION_SETTLED_MS = 200;
/** What the API takes of the words; their place is not cut. */
const QUOTE_MAX_LENGTH = 2000;

/** The words of a remark by their place in the markup of the version on the screen. */
export type TextMark = MarkLook & TextRange;

/**
 * The text of the version as the remarks see it: marks on the words they are about, and the words a
 * reviewer chooses for a new one. It draws nothing of its own, but works on the text beside it, which
 * `app-wiki-content` has rendered. Its styles are for the marks it puts there, hence no encapsulation.
 */
@Component({
    selector: 'app-remark-text',
    template: '',
    styleUrl: './remark-text.component.scss',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemarkTextComponent {
    /** The element that holds the formatted text. */
    readonly text = input.required<HTMLElement>();
    /** The markup the text was formatted from. */
    readonly markup = input.required<string>();
    readonly versionId = input.required<number>();
    readonly marks = input.required<readonly TextMark[]>();
    /** The mark the reader looks at now, which is framed. */
    readonly focusedKey = input<string>();
    readonly canChoose = input.required<boolean>();

    /** The words chosen in the text, or undefined once they are let go. */
    readonly chosen = output<RemarkQuote | undefined>();
    readonly badgePressed = output<string>();

    private readonly document = inject(DOCUMENT);

    private readonly _markedKeys = signal<ReadonlySet<string>>(new Set());
    /** The marks whose words stand on the page: a place may also be in what the formatter does not show. */
    readonly markedKeys = this._markedKeys.asReadonly();

    private joined: { readonly pageText: string; readonly places: PlaceMap } | undefined;

    constructor() {
        afterRenderEffect(() => this.paint(this.marks()));
        afterRenderEffect(() => this.frame(this.focusedKey()));
        inject(DestroyRef).onDestroy(() => clearMarks(this.text()));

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
        findMarks(this.text(), key).at(0)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    private paint(marks: readonly TextMark[]): void {
        const text = this.text();
        clearMarks(text);
        if (marks.length > 0) {
            const places = this.joinPlaces(readPageText(text).text);
            marks.forEach(mark => paintMark(text, places.toPage(mark), mark, key => this.badgePressed.emit(key)));
        }

        this._markedKeys.set(new Set(marks.map(({ key }) => key).filter(key => findMarks(text, key).length > 0)));
        this.frame(untracked(this.focusedKey));
    }

    private frame(key: string | undefined): void {
        this.text()
            .querySelectorAll(`.${FOCUSED_CLASS}`)
            .forEach(mark => mark.classList.remove(FOCUSED_CLASS));
        if (key !== undefined) {
            findMarks(this.text(), key).forEach(mark => mark.classList.add(FOCUSED_CLASS));
        }
    }

    private readSelection(): RemarkQuote | undefined {
        const selection = this.document.getSelection();
        // Firefox selects several pieces at once, with Ctrl held.
        if (selection?.rangeCount !== 1 || selection.isCollapsed) {
            return undefined;
        }
        const range = selection.getRangeAt(0);
        if (!this.text().contains(range.commonAncestorContainer)) {
            return undefined;
        }

        const pageText = readPageText(this.text());
        const onPage = rangeInPage(pageText, range);
        if (!onPage) {
            return undefined;
        }
        const inMarkup = this.joinPlaces(pageText.text).toMarkup(onPage);
        return {
            // Not out of the page's text, which has the folded comments and translations as well.
            text: shorten(selection.toString().trim().replace(/\s+/g, ' ')),
            place: inMarkup && { versionId: this.versionId(), from: inMarkup.from, to: inMarkup.to },
        };
    }

    /** Made once for a text. The text changes only where the article itself rewords a button, «Развернуть» to «Свернуть». */
    private joinPlaces(pageText: string): PlaceMap {
        if (this.joined?.pageText !== pageText) {
            this.joined = { pageText, places: joinPlaces(this.markup(), pageText) };
        }
        return this.joined.places;
    }
}

function shorten(words: string): string {
    if (words.length <= QUOTE_MAX_LENGTH) {
        return words;
    }
    // Half of a surrogate pair at the cut is no character.
    return `${words.slice(0, QUOTE_MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}
