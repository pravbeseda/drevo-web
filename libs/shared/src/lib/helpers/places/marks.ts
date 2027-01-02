/**
 * The marks of the wiki markup that the formatter takes off. Each rule puts as many fillers in place of a mark as the
 * mark has characters, so that the index of every other character stays its place in the markup.
 *
 * The patterns follow the rules of the same names in `packages/wiki-formatter` of the backend, and so does their order.
 */
type MarkRule = (text: string) => string;

/** Stands for a character the reader does not see; the words beside it touch. No text has it: Unicode reserves it. */
export const HIDDEN = '\uFDD0';
/** Stands where a stretch was cut out, so that no rule reads marks inside it. */
export const CUT = '\uFDD1';
/** A line the formatter adds, a caption or the line of sources: where it stands is known, what it says is not. */
export const ADDED_LINE = '\uFDD2';
export const LINE_BREAK = '\n';
const SPACE = ' ';
const STRESS = '\u0301';
const LINK_BRACKETS = HIDDEN.repeat(2);

const remove =
    (mark: RegExp, filler = HIDDEN): MarkRule =>
    text =>
        text.replace(mark, found => filler.repeat(found.length));

const unwrap =
    (wrapped: RegExp, size: number, filler = HIDDEN): MarkRule =>
    text =>
        text.replace(wrapped, found => filler.repeat(size) + found.slice(size, -size) + filler.repeat(size));

/** An address also ends where a note or a comment stood. */
export const WEB_ADDRESS = /(?:https?|ftp):\/\/[^\s[\]\uFDD0\uFDD1]+[^\s.,>:[\];'"!?\uFDD0\uFDD1]/g;

export const SOURCE = /!https?:\/\/[\p{L}\p{M}\p{N}_./?*+=&~#%:()-]+/giu;
/** A picture with a caption. */
export const PICTURE = /@\d{1,9}@/g;
/** A verse of the Bible, `#number#in Russian|in Church Slavonic`; without the sign between the two it is no verse. */
export const VERSE = /#([\d\s]+)#(?:(.+)\||.+)/g;

/** What is gone before the web addresses are looked for. */
export const HIDDEN_MARKS: readonly MarkRule[] = [
    remove(/\{\{(?:youtube|youtube-list|vimeo):[^{}]+\}\}/g, LINE_BREAK),
    remove(/\{\{Метка:[^{}]+\}\}/g), // mark of a map
    remove(/\{\{[^\d^{}]+\}\}/g), // category
    remove(/Главы\([^(),]+,\d+,\d+\)/g, LINE_BREAK), // links to the chapters of a book
    remove(/%%(?:COUNT\d*|Словники)%%/g), // number of articles, list of glossaries
    remove(SOURCE),
];

/** Where one link of a line has no end no later one has, and the rest of the line is not searched again. */
const LINK = /\(\((?!\()(?:(.+?)\)\)(?!\))|.+)/g;

export const SHOWN_MARKS: readonly MarkRule[] = [
    remove(/\(\(Карты:[^()]+\)\)/g),
    text => text.replace(LINK, (found, link?: string) => (link === undefined ? found : unwrapLink(link))),
    remove(/^\uFDD0*:{1,20}(?!:)/gm), // indent
    unwrap(/\*[^\s*](?:[^*\r\n]*[^\s*])?\*/g, 1), // bold
    unwrap(/_[^_\r\n]+_/g, 1), // italic
    unwrap(/~[^\s~](?:[^~\r\n]*[^\s~])?~/g, 1), // signature
    text => text.replace(/(?<=[АаУуЕеОоИиЯяЮюЭэЁёЫыAaEeYyUuOoIi])'/g, STRESS),
    text =>
        text.replace(VERSE, (found, verse: string, words?: string) =>
            words === undefined ? found : ` ${verse} ${words}${LINE_BREAK}`,
        ),
    unwrap(/===.+?===/g, 3, LINE_BREAK),
    unwrap(/==.+?==/g, 2, LINE_BREAK),
];

/** An item of a list or a quote, while its marks are there. */
export const ITEM_OR_QUOTE = /^\uFDD0*[*#>]/;

/** What opens a line, and the pictures: where a caption stands is to be asked before they are gone. */
export const LINE_MARKS: readonly MarkRule[] = [
    remove(PICTURE, SPACE),
    remove(/@-\d{1,9}@/g),
    remove(/^\uFDD0*[*#]{1,20}(?![*#])/gm), // item of a list
    remove(/^\uFDD0*>[> \t]*/gm), // quote
];

/** `((title=label))` is read by its label, `((title))` by the title. */
function unwrapLink(link: string): string {
    const isLastBracketOutside = link.endsWith(')') && link.split(')').length > link.split('(').length;
    const inside = isLastBracketOutside ? link.slice(0, -1) : link;
    const [title] = inside.split('=', 1);
    const label = inside.slice(title.length + 1);

    const shown =
        label.trim() === ''
            ? hideEdgeSpaces(title).padEnd(inside.length, HIDDEN)
            : hideEdgeSpaces(label).padStart(inside.length, HIDDEN);
    return LINK_BRACKETS + shown + LINK_BRACKETS + (isLastBracketOutside ? ')' : '');
}

function hideEdgeSpaces(text: string): string {
    return text.trimStart().padStart(text.length, HIDDEN).trimEnd().padEnd(text.length, HIDDEN);
}
