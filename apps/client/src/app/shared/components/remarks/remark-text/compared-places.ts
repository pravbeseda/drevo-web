import { TextChange } from '../../../helpers/align-diff';
import { hasWords, isWithinWord, quoteWords, trimToWords, wordAround } from './quote-words';
import { FoundWords } from './remark-surface';
import { RemarkQuote } from '@drevo-web/shared';
import { TextRange } from '@drevo-web/shared/places';

interface ComparedText {
    readonly versionId: number;
    readonly text: string;
}

/** The markup of two versions, as it is compared. */
export interface ComparedTexts {
    readonly older: ComparedText;
    readonly newer: ComparedText;
}

/** What of each text a selection holds. */
export interface SelectedText {
    readonly older?: TextRange;
    readonly newer?: TextRange;
}

/** Where the words of a quote stand in a comparison: those of the older text that did not change, in the newer one. */
export function findCompared(
    { place }: RemarkQuote,
    { older, newer }: ComparedTexts,
    changes: readonly TextChange[],
): FoundWords | undefined {
    if (place?.versionId === newer.versionId) {
        return { from: place.from, to: place.to, order: place.from };
    }
    if (place?.versionId !== older.versionId) {
        return undefined;
    }
    const inNewer = toNewer(place, older.text, changes);
    return inNewer
        ? { ...inNewer, order: inNewer.from }
        : {
              from: place.from,
              to: place.to,
              order: startInNewer(place.from, changes),
              isOlder: true,
              unchanged: unchangedOf(place, changes),
          };
}

/**
 * What a remark on the selected words quotes. Words of the newer text come first, for the edit is judged by
 * it; the older one is quoted when the selection holds a word that stands in it alone.
 */
export function quoteOfCompared(
    selected: SelectedText,
    { older, newer }: ComparedTexts,
    changes: readonly TextChange[],
): RemarkQuote | undefined {
    const { newer: chosen } = selected;
    const inNewer = chosen && trimToWords(newer.text, chosen);
    if (inNewer) {
        const broken = selected.older ? brokenWords(selected.older, older.text, newer.text, changes) : [];
        return quoteOf(newer, broken.filter(word => isTouching(word, chosen)).reduce(unite, inNewer));
    }
    const inOlder = selected.older && trimToWords(older.text, selected.older);
    if (!inOlder) {
        return undefined;
    }
    const unchanged = toNewer(inOlder, older.text, changes);
    return unchanged ? quoteOf(newer, unchanged) : quoteOf(older, inOlder);
}

/**
 * The words of the newer text that lost a letter of the selection: a reader who chose it with a piece of
 * such a word means the word. A word that gave way as a whole left nothing in the newer text.
 */
function brokenWords(
    selected: TextRange,
    older: string,
    newer: string,
    changes: readonly TextChange[],
): readonly TextRange[] {
    return changes.flatMap(({ fromA, toA, fromB, toB }) => {
        const chosen = { from: Math.max(fromA, selected.from), to: Math.min(toA, selected.to) };
        // Of a stretch as «д,» the letter alone is out of the word, and the comma may be all that is chosen.
        const isOutOfWord = (at: number): boolean => {
            const word = wordAround(older, at);
            return isWithinWord(older, at) && Math.max(word.from, chosen.from) < Math.min(word.to, chosen.to);
        };
        return [
            ...(isOutOfWord(fromA) ? [wordAround(newer, fromB)] : []),
            ...(isOutOfWord(toA) ? [wordAround(newer, toB)] : []),
        ];
    });
}

function isTouching(a: TextRange, b: TextRange): boolean {
    return a.from <= b.to && b.from <= a.to;
}

function unite(a: TextRange, b: TextRange): TextRange {
    return { from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) };
}

function quoteOf({ versionId, text }: ComparedText, { from, to }: TextRange): RemarkQuote {
    return { text: quoteWords(text.slice(from, to)), place: { versionId, from, to } };
}

/** Undefined when the edit removed a word of the range. */
function toNewer({ from, to }: TextRange, older: string, changes: readonly TextChange[]): TextRange | undefined {
    const isRemoved = changes.some(
        ({ fromA, toA }) => fromA < to && from < toA && hasWords(older.slice(Math.max(fromA, from), Math.min(toA, to))),
    );
    const inNewer = { from: startInNewer(from, changes), to: endInNewer(to, changes) };
    return isRemoved || inNewer.from >= inNewer.to ? undefined : inNewer;
}

/** The stretches of a range of the older text that the newer one has as well. */
function unchangedOf({ from, to }: TextRange, changes: readonly TextChange[]): readonly TextChange[] {
    const inside = changes.filter(({ fromA, toA }) => fromA < to && from < toA);
    const starts = [from, ...inside.map(({ toA }) => toA)];
    const ends = [...inside.map(({ fromA }) => fromA), to];
    return starts
        .map((fromA, index) => ({ fromA, toA: ends[index] }))
        .filter(({ fromA, toA }) => fromA < toA)
        .map(range => ({ ...range, fromB: startInNewer(range.fromA, changes), toB: endInNewer(range.toA, changes) }));
}

/** What was added right before the words is not theirs. */
function startInNewer(from: number, changes: readonly TextChange[]): number {
    const last = changes.filter(({ fromA }) => fromA <= from).at(-1);
    return last ? last.toB + Math.max(from - last.toA, 0) : from;
}

/** Nor is what was added right behind them. */
function endInNewer(to: number, changes: readonly TextChange[]): number {
    const last = changes.filter(({ fromA }) => fromA < to).at(-1);
    if (!last) {
        return to;
    }
    return to < last.toA ? last.fromB : last.toB + to - last.toA;
}
