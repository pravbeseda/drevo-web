import { ADDED_LINE } from './marks';
import { diffArrays } from 'diff';

/** A run of equal elements: `length` of them from `a` in one list and from `b` in the other. */
interface EqualRun {
    readonly a: number;
    readonly b: number;
    readonly length: number;
}

interface Token {
    readonly text: string;
    readonly at: number;
}

// shortcut: a stretch with more edits gets no places, upgrade when a page differs that much from its own markup.
// The time grows with the square of the edits, and two long texts that do not belong together would take minutes.
const MAX_EDITS = 1000;

/** A word, or a sign that stands for itself; spaces differ on a page and are left out. */
const TOKEN = /[\p{L}\p{M}\p{N}]+|\S/gu;

/**
 * The words of `a` that stand in `b` as well, in order.
 *
 * Whole lines are compared first, and words only between equal lines. Otherwise the last full stop of a news item would
 * be found in the line of sources under it, and a caption could be taken for the same words in the text. An ADDED_LINE
 * of `a` takes a line that `b` repeats, so that the line of the text is matched with the copy that is its own.
 */
export function matchWords(a: string, b: string): EqualRun[] {
    const linesA = tokensByLine(a);
    const linesB = tokensByLine(b);
    const matched: EqualRun[] = [];

    const match = (tokensA: readonly Token[], tokensB: readonly Token[]): void => {
        for (const run of equalRuns(tokensA.map(textOf), tokensB.map(textOf))) {
            for (let i = 0; i < run.length; i++) {
                const { text, at } = tokensA[run.a + i];
                matched.push({ a: at, b: tokensB[run.b + i].at, length: text.length });
            }
        }
    };

    const keysA = linesA.map(keyOf);
    const keysB = linesB.map(keyOf);
    const repeated = repeatedLines(keysA, keysB);
    const isSameLine = (lineA: string, lineB: string): boolean =>
        lineA === lineB || (lineA === ADDED_LINE && repeated.has(lineB));

    let nextA = 0;
    let nextB = 0;
    const end: EqualRun = { a: linesA.length, b: linesB.length, length: 0 };
    for (const run of [...equalRuns(keysA, keysB, isSameLine), end]) {
        match(linesA.slice(nextA, run.a).flat(), linesB.slice(nextB, run.b).flat());
        for (let i = 0; i < run.length; i++) match(linesA[run.a + i], linesB[run.b + i]);
        nextA = run.a + run.length;
        nextB = run.b + run.length;
    }
    return matched;
}

/** The lines of `a` that `b` has more copies of: one of the copies is no line of the text. */
function repeatedLines(a: readonly string[], b: readonly string[]): ReadonlySet<string> {
    const copies = new Map<string, number>();
    for (const line of a) copies.set(line, (copies.get(line) ?? 0) + 1);

    const repeated = new Set<string>();
    for (const line of b) {
        const left = copies.get(line);
        if (left === 0) repeated.add(line);
        else if (left !== undefined) copies.set(line, left - 1);
    }
    return repeated;
}

const textOf = (token: Token): string => token.text;
const keyOf = (line: readonly Token[]): string => line.map(textOf).join(' ');

function tokensByLine(text: string): Token[][] {
    const lines: Token[][] = [];
    let start = 0;
    for (const line of text.split('\n')) {
        const offset = start;
        const tokens = Array.from(line.matchAll(TOKEN), found => ({ text: found[0], at: offset + found.index }));
        if (tokens.length > 0) lines.push(tokens);
        start += line.length + 1;
    }
    return lines;
}

/** Read from the end: where equal elements repeat, the last copy is matched, as a caption stands before its words. */
function equalRuns(
    a: readonly string[],
    b: readonly string[],
    comparator?: (fromA: string, fromB: string) => boolean,
): EqualRun[] {
    const runs: EqualRun[] = [];
    let endA = a.length;
    let endB = b.length;
    const changes = diffArrays([...a].reverse(), [...b].reverse(), { maxEditLength: MAX_EDITS, comparator });
    for (const { added, removed, count } of changes ?? []) {
        if (!added) endA -= count;
        if (!removed) endB -= count;
        if (!added && !removed) runs.push({ a: endA, b: endB, length: count });
    }
    return runs.reverse();
}
