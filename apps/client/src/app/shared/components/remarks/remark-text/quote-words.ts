import { TextRange } from '@drevo-web/shared/places';

/** What the API takes of the words; their place is not cut. */
const QUOTE_MAX_LENGTH = 2000;
const LETTER = /[\p{L}\p{N}]/u;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;

/** The words as a remark quotes them: in one line, and no longer than the API takes. */
export function quoteWords(words: string): string {
    const line = words.trim().replace(/\s+/g, ' ');
    if (line.length <= QUOTE_MAX_LENGTH) {
        return line;
    }
    // Half of a surrogate pair at the cut is no character.
    return `${line.slice(0, QUOTE_MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

export function hasWords(text: string): boolean {
    return LETTER.test(text);
}

/** The range with the words at its ends made whole. */
export function toWholeWords(text: string, range: TextRange): TextRange {
    const isInWord = (at: number): boolean => WORD_CHARACTER.test(text.charAt(at));
    let { from, to } = range;
    while (isInWord(from) && isInWord(from - 1)) {
        from -= 1;
    }
    while (isInWord(to - 1) && isInWord(to)) {
        to += 1;
    }
    return { from, to };
}

/** The range without the blanks around its words; undefined when it holds none. */
export function trimToWords(text: string, { from, to }: TextRange): TextRange | undefined {
    const words = text.slice(from, to);
    return hasWords(words) ? { from: to - words.trimStart().length, to: from + words.trimEnd().length } : undefined;
}
