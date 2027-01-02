import { TextChange } from '../../../helpers/align-diff';
import { hasWords, quoteWords, toWholeWords, trimToWords } from './quote-words';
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
    const inNewer = selected.newer && trimToWords(newer.text, selected.newer);
    if (inNewer) {
        return quoteOf(newer, selected.older ? mendWords(newer.text, inNewer, changes) : inNewer);
    }
    const inOlder = selected.older && trimToWords(older.text, selected.older);
    if (!inOlder) {
        return undefined;
    }
    const unchanged = toNewer(inOlder, older.text, changes);
    return unchanged ? quoteOf(newer, unchanged) : quoteOf(older, inOlder);
}

/** A letter removed out of a word breaks it in two, and a reader who chose one half with that letter means the word. */
function mendWords(text: string, { from, to }: TextRange, changes: readonly TextChange[]): TextRange {
    const isBrokenAt = (at: number): boolean =>
        changes.some(({ fromA, toA, fromB, toB }) => fromA < toA && fromB <= at && at <= toB);
    const whole = toWholeWords(text, { from, to });
    return { from: isBrokenAt(from) ? whole.from : from, to: isBrokenAt(to) ? whole.to : to };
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
