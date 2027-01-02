import { TextChange } from '../../../helpers/align-diff';
import { RemarkQuote } from '@drevo-web/shared';
import { TextRange } from '@drevo-web/shared/places';

/** What the words of one remark are marked with. */
export interface MarkLook {
    /** Tells the marks of one remark from those of another. */
    readonly key: string;
    /** What the badge behind the words says. */
    readonly label: string;
    /** The same for a screen reader. */
    readonly title: string;
    readonly isDraft: boolean;
}

/** Where the words of a remark stand in what is on the screen. */
export interface FoundWords extends TextRange {
    /** Puts the remarks in the order the text is read in. */
    readonly order: number;
    /** The range is one of the older text of a comparison: the edit removed a word of it. */
    readonly isOlder?: boolean;
    /** What is left of such a range in the newer text. */
    readonly unchanged?: readonly TextChange[];
}

export type TextMark = MarkLook & FoundWords;

/** The text the remarks are about, as one page shows it: `app-remark-text` marks words in it and asks which are chosen. */
export interface RemarkSurface {
    /** Undefined when the words are of another version, or stand in no markup. May read signals. */
    find(quote: RemarkQuote): FoundWords | undefined;
    /** Puts these marks in place of the ones before, and answers the keys of those whose words are there. May read signals. */
    paint(marks: readonly TextMark[], onBadgePressed: (key: string) => void): ReadonlySet<string>;
    /** Frames the words the reader looks at now. */
    frame(key: string | undefined): void;
    /** Brings the words of a mark into the middle of the screen. */
    show(key: string): void;
    /** What a remark on the selected words quotes; undefined when they are not of this text. */
    read(selection: Selection, range: Range): RemarkQuote | undefined;
    /** Leaves the text as it was. */
    clear(): void;
}
