import type { TextRange } from './places.types';

/** A character the reader sees and the markup it comes from; no place when the formatter adds it. */
export interface ShownCharacter {
    readonly text: string;
    readonly place?: TextRange;
}

/** Characters shown as they are written; `offset` is where `text` begins in the markup. */
export function shownAsWritten(text: string, offset: number): ShownCharacter[] {
    return text.split('').map((unit, i) => ({ text: unit, place: { from: offset + i, to: offset + i + 1 } }));
}

export function addedByFormatter(text: string): ShownCharacter[] {
    return text.split('').map(unit => ({ text: unit }));
}
