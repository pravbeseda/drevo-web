import { enclosed } from './enclosed';
import type { Stretch } from './enclosed';
import {
    ADDED_LINE,
    CUT,
    HIDDEN,
    HIDDEN_MARKS,
    ITEM_OR_QUOTE,
    LINE_BREAK,
    LINE_MARKS,
    PICTURE,
    SHOWN_MARKS,
    SOURCE,
    VERSE,
    WEB_ADDRESS,
} from './marks';
import { addedByFormatter, shownAsWritten } from './shown-character';
import type { ShownCharacter } from './shown-character';
import { shownAddress, withoutOuterBrackets } from './web-address';

const INLINE_CODE = /(?<![\p{L}\p{N}`])`[^`\s](?:[^`\r\n]*[^`\s])?`(?![\p{L}\p{N}`])/gu;
const INLINE_CODE_MARK = '`';
const NOWIKI_OPEN = '<nowiki>';
const NOWIKI_CLOSE = '</nowiki>';
const NOTE_OPEN = '[[';
const NOTE_CLOSE = ']]';
const COMMENT_OPEN = '[*';
const COMMENT_CLOSE = '*]';
const BLANK_LINE = /^[\s\uFDD0]*$/;
const ADDED = LINE_BREAK + ADDED_LINE + LINE_BREAK;

interface Cut {
    readonly length: number;
    readonly shown: readonly ShownCharacter[];
}

/** A stretch of the markup while its marks are taken off; the text never changes its length. */
export class MarkedText {
    private readonly cuts = new Map<number, readonly ShownCharacter[]>();
    /** What the formatter adds before the character of the text with that index. */
    private readonly inserted = new Map<number, ShownCharacter[]>();

    /** `offset` is where the text begins in the markup. */
    constructor(
        private text: string,
        private readonly offset: number,
    ) {
        this.cutLiterals(text.matchAll(INLINE_CODE), INLINE_CODE_MARK, INLINE_CODE_MARK);
        this.cutLiterals(enclosed(this.text, NOWIKI_OPEN, NOWIKI_CLOSE), NOWIKI_OPEN, NOWIKI_CLOSE);
    }

    /** Takes the notes out; `show` is given the place of the text of each and tells what stands for it. */
    cutNotes(show: (from: number, to: number) => readonly ShownCharacter[]): void {
        this.cut(enclosed(this.text, NOTE_OPEN, NOTE_CLOSE), ({ length }, place) => ({
            length,
            shown: show(place + NOTE_OPEN.length, place + length - NOTE_CLOSE.length),
        }));
    }

    read(): readonly ShownCharacter[] {
        this.cut(enclosed(this.text, COMMENT_OPEN, COMMENT_CLOSE, 0), ({ length }) => ({ length, shown: [] }));
        if (this.text.search(SOURCE) >= 0) this.insert(this.text.length, ADDED);
        this.applyRules(HIDDEN_MARKS);
        this.cut(this.text.matchAll(WEB_ADDRESS), (found, place) => {
            const address = withoutOuterBrackets(found);
            return { length: address.length, shown: shownAddress(address, place) };
        });
        this.insertVerseNumbers();
        this.applyRules(SHOWN_MARKS);
        this.insertCaptions();
        this.applyRules(LINE_MARKS);

        const characters = shownAsWritten(this.text, this.offset).flatMap((character, index) => {
            const inserted = this.inserted.get(index);
            return inserted ? inserted.concat(this.shownFor(character, index)) : this.shownFor(character, index);
        });
        return characters.concat(this.inserted.get(this.text.length) ?? []);
    }

    private shownFor(character: ShownCharacter, index: number): ShownCharacter | readonly ShownCharacter[] {
        if (character.text === HIDDEN) return [];
        return character.text === CUT ? (this.cuts.get(index) ?? []) : character;
    }

    private insert(index: number, text: string): void {
        const inserted = this.inserted.get(index) ?? [];
        inserted.push(...addedByFormatter(text));
        this.inserted.set(index, inserted);
    }

    /** The number of a verse is shown before each of its two columns. */
    private insertVerseNumbers(): void {
        for (const verse of this.text.matchAll(VERSE)) {
            const [written, number] = verse;
            const isVerse = verse.at(2) !== undefined;
            if (isVerse) this.insert(verse.index + written.length, `${number} `);
        }
    }

    /** A caption stands above the paragraph its picture is in, but inside an item of a list or a quote in its place. */
    private insertCaptions(): void {
        let paragraph = 0;
        let start = 0;
        for (const line of this.text.split(LINE_BREAK)) {
            const end = start + line.length + 1;
            const isItem = ITEM_OR_QUOTE.test(line);
            for (const { index } of line.matchAll(PICTURE)) this.insert(isItem ? start + index : paragraph, ADDED);
            if (isItem || BLANK_LINE.test(line)) paragraph = end;
            start = end;
        }
    }

    private cutLiterals(found: Iterable<Stretch>, open: string, close: string): void {
        this.cut(found, (written, place) => ({
            length: written.length,
            shown: shownAsWritten(written.slice(open.length, -close.length), place + open.length),
        }));
    }

    /** Puts stretches out of reach of the later rules; `show` tells what the reader sees in place of each. */
    private cut(stretches: Iterable<Stretch>, show: (written: string, place: number) => Cut): void {
        let result = '';
        let end = 0;
        for (const { 0: written, index } of stretches) {
            const { length, shown } = show(written, this.offset + index);
            this.cuts.set(index, shown);
            result += this.text.slice(end, index) + (shown.length > 0 ? CUT : HIDDEN).padEnd(length, HIDDEN);
            end = index + length;
        }
        this.text = result + this.text.slice(end);
    }

    private applyRules(rules: typeof SHOWN_MARKS): void {
        this.text = rules.reduce((text, rule) => rule(text), this.text);
    }
}
