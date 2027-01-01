import { addedByFormatter } from './shown-character';
import type { ShownCharacter } from './shown-character';

const MAX_SHOWN = 70;
const SHOWN_START = 60;
const SHOWN_END = 3;
const UNREADABLE = '?';

// A UTF-8 character of two to four bytes, an encoded byte of its own, or a plain character.
const ENCODED_CHARACTER = /%[c-f][\da-f](?:%[89ab][\da-f]){1,3}|%[\da-f]{2}|./giu;

/** The formatter leaves the closing brackets that were not opened inside the address out of the link. */
export function withoutOuterBrackets(address: string): string {
    const excess = address.split(')').length - address.split('(').length;
    return address.endsWith(')') && excess > 0 ? address.slice(0, -excess) : address;
}

/** An address as ExternalLinkRule shows it: decoded, and a long one without its middle. */
export function shownAddress(address: string, offset: number): ShownCharacter[] {
    const characters = Array.from(address.matchAll(ENCODED_CHARACTER), ({ 0: written, index }) => ({
        text: decode(written),
        place: { from: offset + index, to: offset + index + written.length },
    }));

    return characters.length <= MAX_SHOWN
        ? characters
        : [...characters.slice(0, SHOWN_START), ...addedByFormatter('...'), ...characters.slice(-SHOWN_END)];
}

function decode(written: string): string {
    if (written === '+') return ' ';
    if (written.length === 1) return written;
    try {
        return decodeURIComponent(written);
    } catch {
        return UNREADABLE;
    }
}
