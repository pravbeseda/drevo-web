/** A stretch of a text that a rule takes as a whole; a match of a regular expression is one. */
export interface Stretch {
    readonly 0: string;
    readonly index: number;
}

/**
 * The stretches from `open` to the nearest `close`, both included, over any number of lines.
 *
 * Where one has no end, no later one has: a regular expression would search the rest anew from every `open`.
 */
export function* enclosed(text: string, open: string, close: string, minLength = 1): Generator<Stretch> {
    let index = text.indexOf(open);
    while (index >= 0) {
        const end = text.indexOf(close, index + open.length + minLength);
        if (end < 0) return;
        yield { 0: text.slice(index, end + close.length), index };
        index = text.indexOf(open, end + close.length);
    }
}
