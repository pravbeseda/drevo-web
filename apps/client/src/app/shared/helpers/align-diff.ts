import type { DiffChange } from '@drevo-web/shared/diff';

/** A stretch of the older text and what stands in its place in the newer, in UTF-16 code units; the ends are not included. */
export interface TextChange {
    readonly fromA: number;
    readonly toA: number;
    readonly fromB: number;
    readonly toB: number;
}

/** Letters that follow one another in a piece of the engine as they do in its text. */
export interface AlignedRun {
    /** Where the run begins in the piece. */
    readonly at: number;
    readonly length: number;
    /** Where it begins in the text: the older one for a removed piece, the newer one for the others. */
    readonly from: number;
}

export interface AlignedDiff {
    /** The runs of each piece, in the engine's order. Whitespace the engine reads in its own way is in none. */
    readonly runs: readonly (readonly AlignedRun[])[];
    /** What differs between the texts: the whitespace and the marks the engine passes over as well. */
    readonly changes: readonly TextChange[];
}

const COMBINING_MARK = /\p{M}/u;
const SPACE = /\s/;
const SPACE_OR_MARK = /[\s\p{M}]/u;

interface Cursor {
    readonly source: string;
    at: number;
}

interface Run {
    readonly from: number;
    readonly to: number;
}

/** Finds the pieces of a diff engine in the two texts; nothing when they do not match them, since the offsets would drift. */
export function alignDiff(a: string, b: string, pieces: readonly DiffChange[]): AlignedDiff | undefined {
    const runs: AlignedRun[][] = [];
    const changes: TextChange[] = [];
    const cursorA: Cursor = { source: a, at: 0 };
    const cursorB: Cursor = { source: b, at: 0 };
    for (const { type, text } of pieces) {
        const fromA = cursorA.at;
        const fromB = cursorB.at;
        const letters: AlignedRun[] = [];
        runs.push(letters);
        if (type === 'equal') {
            // JsDiff ignores whitespace and drops some marks, so what an unchanged piece reads differently is a change.
            const read = advance(text, [cursorA, cursorB], letters, ([gapA, gapB]) =>
                addGap(changes, a, b, gapA, gapB),
            );
            if (!read) return undefined;
        } else {
            if (!advance(text, [type === 'insert' ? cursorB : cursorA], letters)) return undefined;
            addChange(changes, { fromA, toA: cursorA.at, fromB, toB: cursorB.at });
        }
    }
    if (skip(a, cursorA.at, SPACE_OR_MARK) !== a.length || skip(b, cursorB.at, SPACE_OR_MARK) !== b.length) {
        return undefined;
    }
    addGap(changes, a, b, { from: cursorA.at, to: a.length }, { from: cursorB.at, to: b.length });
    return { runs, changes };
}

function addGap(changes: TextChange[], a: string, b: string, gapA: Run, gapB: Run): void {
    if (a.slice(gapA.from, gapA.to) !== b.slice(gapB.from, gapB.to)) {
        addChange(changes, { fromA: gapA.from, toA: gapA.to, fromB: gapB.from, toB: gapB.to });
    }
}

// A deletion and an insertion side by side are one replacement.
function addChange(changes: TextChange[], change: TextChange): void {
    const last = changes.at(-1);
    if (last?.toA === change.fromA && last.toB === change.fromB) {
        changes[changes.length - 1] = { ...last, toA: change.toA, toB: change.toB };
    } else {
        changes.push(change);
    }
}

// Letters that go on from the last run are a part of it.
function addLetters(runs: AlignedRun[], at: number, length: number, from: number): void {
    const last = runs.at(-1);
    if (last && last.at + last.length === at && last.from + last.length === from) {
        runs[runs.length - 1] = { ...last, length: last.length + length };
    } else if (length > 0) {
        runs.push({ at, length, from });
    }
}

// Moves every cursor past `text`, false on a mismatch. A whitespace run may differ from the text's,
// and the combining marks the engine dropped (JsDiff strips them after whitespace) are stepped over;
// `onGap` gets each cursor's run of either.
function advance(
    text: string,
    cursors: readonly Cursor[],
    letters: AlignedRun[],
    onGap?: (runs: readonly Run[]) => void,
): boolean {
    const own = cursors[cursors.length - 1];
    let i = 0;
    while (i < text.length) {
        if (SPACE.test(text[i]) || cursors.some(({ source, at }) => SPACE.test(source.charAt(at)))) {
            const end = skip(text, i, SPACE);
            const runs = cursors.map(readSpace);
            const { from, to } = runs[runs.length - 1];
            if (text.slice(i, end) === own.source.slice(from, to)) {
                addLetters(letters, i, end - i, from);
            }
            i = end;
            onGap?.(runs);
        } else if (cursors.some(cursor => atDroppedMark(cursor, text[i]))) {
            // Whitespace may follow the marks, so the loop looks at it again.
            const runs = cursors.map(cursor => readDroppedMarks(cursor, text[i]));
            onGap?.(runs);
        } else {
            addLetters(letters, i, 1, own.at);
            if (!cursors.every(cursor => readChar(cursor, text[i]))) return false;
            i++;
        }
    }
    return true;
}

function readSpace(cursor: Cursor): Run {
    const from = cursor.at;
    cursor.at = skip(cursor.source, from, SPACE);
    return { from, to: cursor.at };
}

function atDroppedMark({ source, at }: Cursor, char: string): boolean {
    return source[at] !== char && COMBINING_MARK.test(source.charAt(at));
}

function readDroppedMarks(cursor: Cursor, char: string): Run {
    const from = cursor.at;
    if (atDroppedMark(cursor, char)) cursor.at = skipMarks(cursor.source, from);
    return { from, to: cursor.at };
}

function readChar(cursor: Cursor, char: string): boolean {
    if (cursor.source[cursor.at] !== char) return false;
    cursor.at++;
    return true;
}

function skipMarks(source: string, pos: number): number {
    return skip(source, pos, COMBINING_MARK);
}

function skip(source: string, pos: number, chars: RegExp): number {
    let at = pos;
    while (at < source.length && chars.test(source[at])) at++;
    return at;
}
