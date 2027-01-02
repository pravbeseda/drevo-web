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

/** Whether a word goes on from one side of the offset to the other. */
export function isWithinWord(text: string, at: number): boolean {
    return isWordCharacter(text, at - 1) && isWordCharacter(text, at);
}

/** The word that stands at the offset, or ends or begins there. */
export function wordAround(text: string, at: number): TextRange {
    let from = at;
    let to = at;
    while (isWordCharacter(text, from - 1)) {
        from -= 1;
    }
    while (isWordCharacter(text, to)) {
        to += 1;
    }
    return { from, to };
}

function isWordCharacter(text: string, at: number): boolean {
    return WORD_CHARACTER.test(text.charAt(at));
}

/** The range without the blanks around its words; undefined when it holds none. */
export function trimToWords(text: string, { from, to }: TextRange): TextRange | undefined {
    const words = text.slice(from, to);
    return hasWords(words) ? { from: to - words.trimStart().length, to: from + words.trimEnd().length } : undefined;
}
