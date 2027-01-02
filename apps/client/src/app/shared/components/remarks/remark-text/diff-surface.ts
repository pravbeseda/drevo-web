import { DiffViewComponent, DrawnItem, DrawnPiece } from '../../diff-view/diff-view.component';
import { ComparedTexts, findCompared, quoteOfCompared } from './compared-places';
import { clearMarks, findMarks, frameMarks, NO_BADGE, paintMark } from './page-marks';
import { selectedOf, TextChunk } from './page-text';
import { quoteWords } from './quote-words';
import { FoundWords, RemarkSurface, TextMark } from './remark-surface';
import { RemarkQuote } from '@drevo-web/shared';
import { TextRange } from '@drevo-web/shared/places';

const FOLDED_SELECTOR = '.diff-collapsed-lines';

/** Which text the chunk is of. */
interface DrawnChunk extends TextChunk {
    readonly isOlder: boolean;
}

/** The comparison as `app-diff-view` draws it: one text, with what was removed from the older among the words of the newer. */
export class DiffSurface implements RemarkSurface {
    private marks: readonly TextMark[] = [];
    /** Its words are to be brought up once the lines they stand in are drawn. */
    private awaitedKey: string | undefined;

    constructor(
        private readonly view: DiffViewComponent,
        private readonly texts: ComparedTexts,
    ) {}

    find(quote: RemarkQuote): FoundWords | undefined {
        return this.view.isPlaced() ? findCompared(quote, this.texts, this.view.changes()) : undefined;
    }

    paint(marks: readonly TextMark[], onBadgePressed: (key: string) => void): ReadonlySet<string> {
        const items = this.view.items();
        const content = this.view.content();
        this.marks = marks;
        if (!content) {
            return new Set();
        }
        clearMarks(content);
        for (const mark of marks) {
            const unchanged = mark.isOlder ? newerPartsOf(mark) : [];
            const endsUnchanged = mark.unchanged?.at(-1)?.toA === mark.to;
            const readOf = (isOlder: boolean) => () => readDrawn(content, items, isOlder);
            paintMark(readOf(mark.isOlder ?? false), [mark], mark, onBadgePressed, endsUnchanged ? NO_BADGE : 0);
            paintMark(readOf(false), unchanged, mark, onBadgePressed, endsUnchanged ? unchanged.length - 1 : NO_BADGE);
        }
        if (this.awaitedKey !== undefined) {
            this.scrollTo(this.awaitedKey);
            this.awaitedKey = undefined;
        }
        // Those in the folded lines too, which `show` unfolds.
        return new Set(marks.map(({ key }) => key));
    }

    frame(key: string | undefined): void {
        const content = this.view.content();
        if (content) {
            frameMarks(content, key);
        }
    }

    show(key: string): void {
        const mark = this.marks.find(one => one.key === key);
        if (mark && this.isFolded(mark)) {
            this.awaitedKey = key;
            this.view.unfold();
        } else {
            this.scrollTo(key);
        }
    }

    read(selection: Selection, range: Range): RemarkQuote | undefined {
        const content = this.view.content();
        if (!content?.contains(range.commonAncestorContainer)) {
            return undefined;
        }
        if (!this.view.isPlaced()) {
            return { text: quoteWords(selection.toString()) };
        }
        const items = this.view.items();
        return quoteOfCompared(
            {
                older: selectedOf(readDrawn(content, items, true), range),
                newer: selectedOf(readDrawn(content, items, false), range),
            },
            this.texts,
            this.view.changes(),
        );
    }

    clear(): void {
        const content = this.view.content();
        if (content) {
            clearMarks(content);
        }
    }

    private scrollTo(key: string): void {
        const content = this.view.content();
        const mark = content && findMarks(content, key).at(0);
        mark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    /** Whether any of the mark stands in the folded lines; those did not change, so they are of the newer text. */
    private isFolded(mark: TextMark): boolean {
        if (!this.view.collapsed()) {
            return false;
        }
        const { text } = this.texts.newer;
        const drawn = this.view
            .items()
            .filter(isPiece)
            .filter(({ type }) => type !== 'delete');
        return newerPartsOf(mark).some(({ from, to }) => {
            let read = from;
            for (const piece of drawn) {
                const start = piece.from ?? Infinity;
                const end = start + piece.text.length;
                if (read < end && start < to) {
                    if (text.slice(read, start).trim()) {
                        return true;
                    }
                    read = end;
                }
            }
            return text.slice(read, to).trim() !== '';
        });
    }
}

/** What of a mark stands in the newer text. */
function newerPartsOf({ from, to, isOlder, unchanged = [] }: TextMark): readonly TextRange[] {
    return isOlder ? unchanged.map(({ fromB, toB }) => ({ from: fromB, to: toB })) : [{ from, to }];
}

/** Where the letters of one of the texts stand on the page. The text nodes hold the drawn pieces one after another. */
function readDrawn(content: HTMLElement, items: readonly DrawnItem[], isOlder: boolean): readonly TextChunk[] {
    const chunks: DrawnChunk[] = [];
    const nodes = textNodesOf(content);
    let node = nodes.next().value;
    let offset = 0;

    for (const piece of items.filter(isPiece)) {
        let read = 0;
        while (node && read < piece.text.length) {
            const length = Math.min(piece.text.length - read, node.length - offset);
            if (piece.from !== undefined) {
                chunks.push({ node, offset, from: piece.from + read, length, isOlder: piece.type === 'delete' });
            }
            read += length;
            offset += length;
            if (offset === node.length) {
                node = nodes.next().value;
                offset = 0;
            }
        }
    }
    return chunks.filter(chunk => chunk.isOlder === isOlder);
}

function* textNodesOf(content: HTMLElement): Generator<Text, undefined> {
    const walker = content.ownerDocument.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (!node.parentElement?.closest(FOLDED_SELECTOR)) {
            yield node;
        }
    }
    return undefined;
}

function isPiece(item: DrawnItem): item is DrawnPiece {
    return !('foldedLines' in item);
}
