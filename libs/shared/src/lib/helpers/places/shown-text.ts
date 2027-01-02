import { MarkedText } from './marked-text';
import type { TextRange } from './places.types';
import { addedByFormatter } from './shown-character';

/** A note equal to an earlier one: the page shows both as one, and `first` is where that one begins. */
export interface RepeatedNote extends TextRange {
    readonly first: number;
}

/** What the reader sees of a markup, without the captions and the lines the formatter makes of its own. */
interface ShownText {
    readonly text: string;
    /** The place in the markup of each UTF-16 unit of `text`; undefined for what the formatter adds. */
    readonly places: readonly (TextRange | undefined)[];
    readonly repeatedNotes: readonly RepeatedNote[];
}

export function readShownText(markup: string): ShownText {
    const notes = new Map<string, { readonly number: number; readonly from: number }>();
    const repeatedNotes: RepeatedNote[] = [];

    const body = new MarkedText(markup, 0);
    body.cutNotes((from, to) => {
        const text = markup.slice(from, to);
        const first = notes.get(text);
        if (first) repeatedNotes.push({ from, to, first: first.from });

        const note = first ?? { number: notes.size + 1, from };
        notes.set(text, note);
        return addedByFormatter(`[${note.number}]`);
    });

    const atTheFoot = Array.from(notes, ([text, { number, from }]) => [
        ...addedByFormatter(`\n[${number}] `),
        ...new MarkedText(text, from).read(),
    ]);
    const characters = [...body.read(), ...atTheFoot.flat()];

    return {
        text: characters.map(character => character.text).join(''),
        places: characters.flatMap(({ text, place }) => text.split('').map(() => place)),
        repeatedNotes,
    };
}
