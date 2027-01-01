import { matchWords } from './matching-words';
import type { PlaceMap, TextRange } from './places.types';
import { readShownText } from './shown-text';
import type { RepeatedNote } from './shown-text';

const WORD_CHARACTER = /[\p{L}\p{N}]/u;
/** The number of a note among the words; the one that opens the note at the foot stands first in its line. */
const NOTE_NUMBER_IN_TEXT = /(?<!\n)\[\d+\]/g;

/** Joins a page to its markup once; the map then answers any number of questions about the two. */
export function joinPlaces(markup: string, pageText: string): PlaceMap {
    const shown = readShownText(markup);
    const places = new Array<TextRange | undefined>(pageText.length).fill(undefined);
    for (const { a, b, length } of matchWords(shown.text, pageText)) {
        for (let i = 0; i < length; i++) places[b + i] = shown.places[a + i];
    }

    return {
        toMarkup: onPage => {
            const found = places.slice(onPage.from, onPage.to).filter(place => place !== undefined);
            return found.length === 0 ? undefined : hull(found);
        },
        toPage: inMarkup => {
            const wanted = [inMarkup, ...inFirstNotes(inMarkup, shown.repeatedNotes)];
            return pieces(pageText, index => {
                const place = places[index];
                return place !== undefined && wanted.some(range => overlap(range, place));
            });
        },
    };
}

const overlap = (a: TextRange, b: TextRange): boolean => a.from < b.to && b.from < a.to;

function hull(ranges: readonly TextRange[]): TextRange {
    return ranges.reduce((all, { from, to }) => ({ from: Math.min(all.from, from), to: Math.max(all.to, to) }));
}

/** The parts of a range that lie in repeated notes, moved to the first note of the same text: only that one is shown. */
function inFirstNotes(range: TextRange, repeated: readonly RepeatedNote[]): TextRange[] {
    return repeated
        .filter(note => overlap(note, range))
        .map(note => ({
            from: note.first + Math.max(range.from - note.from, 0),
            to: note.first + Math.min(range.to, note.to) - note.from,
        }));
}

/** The stretches of the page whose characters are painted, together with what stands between them and is no word. */
function pieces(pageText: string, isPainted: (index: number) => boolean): TextRange[] {
    const found: TextRange[] = [];
    for (let index = 0; index < pageText.length; index++) {
        if (!isPainted(index)) continue;
        const last = found.at(-1);
        if (last && hasNoWords(pageText.slice(last.to, index))) {
            found[found.length - 1] = { from: last.from, to: index + 1 };
        } else {
            found.push({ from: index, to: index + 1 });
        }
    }
    return found;
}

const hasNoWords = (between: string): boolean => !WORD_CHARACTER.test(between.replace(NOTE_NUMBER_IN_TEXT, ''));
