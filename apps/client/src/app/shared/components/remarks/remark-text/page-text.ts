import { trimToWords } from './quote-words';
import { TextRange } from '@drevo-web/shared/places';

/** Elements that begin and end a line of their own for the reader. */
const BLOCK_SELECTOR =
    'section,article,div,table,tr,figure,figcaption,iframe,ul,ol,li,blockquote,h1,h2,h3,h4,h5,h6,p,pre,br,hr';
const UNSEEN_SELECTOR = 'script,style';
const LINE = /[^\n]+\n?|\n/g;

/** A run of characters that stand in one text node as they stand in the text. */
export interface TextChunk {
    readonly node: Text;
    /** Where the run begins in the node. */
    readonly offset: number;
    /** Where it begins in the text. */
    readonly from: number;
    readonly length: number;
}

/** What a reader sees of the formatted text, each block on a line of its own, and where each letter of it stands. */
export interface PageText {
    readonly text: string;
    readonly chunks: readonly TextChunk[];
}

/** One line break at a time and none to begin with: the formatter writes breaks of its own between the blocks. */
export function readPageText(root: HTMLElement): PageText {
    const chunks: TextChunk[] = [];
    let text = '';
    const isAtLineStart = (): boolean => text === '' || text.endsWith('\n');
    const breakLine = (): void => {
        if (!isAtLineStart()) {
            text += '\n';
        }
    };

    const readText = (node: Text): void => {
        for (const line of node.data.matchAll(LINE)) {
            if (line[0] === '\n' && isAtLineStart()) {
                continue;
            }
            chunks.push({ node, offset: line.index, from: text.length, length: line[0].length });
            text += line[0];
        }
    };

    const visit = (parent: Element): void => {
        for (const node of parent.childNodes) {
            if (isText(node)) {
                readText(node);
            } else if (isElement(node) && !node.matches(UNSEEN_SELECTOR)) {
                const isBlock = node.matches(BLOCK_SELECTOR);
                if (isBlock) {
                    breakLine();
                }
                visit(node);
                if (isBlock) {
                    breakLine();
                }
            }
        }
    };

    visit(root);
    return { text, chunks };
}

/** Where the words of a browser range stand in the text, without the blanks around them; undefined when it holds none. */
export function rangeInPage({ text, chunks }: PageText, range: Range): TextRange | undefined {
    const selected = selectedOf(chunks, range);
    return selected && trimToWords(text, selected);
}

/** What of the text these chunks are of a browser range holds. */
export function selectedOf(chunks: readonly TextChunk[], range: Range): TextRange | undefined {
    let selected: TextRange | undefined;
    for (const chunk of chunks.filter(({ node }) => range.intersectsNode(node))) {
        const start = chunk.node === range.startContainer ? range.startOffset : 0;
        const end = chunk.node === range.endContainer ? range.endOffset : chunk.node.length;
        const startInChunk = clamp(start - chunk.offset, chunk.length);
        const endInChunk = clamp(end - chunk.offset, chunk.length);
        // A node of several lines has a chunk for each, and the range may run through one of them alone.
        if (startInChunk < endInChunk) {
            selected = {
                from: Math.min(selected?.from ?? Infinity, chunk.from + startInChunk),
                to: Math.max(selected?.to ?? 0, chunk.from + endInChunk),
            };
        }
    }
    return selected;
}

function clamp(offset: number, length: number): number {
    return Math.min(Math.max(offset, 0), length);
}

function isText(node: Node): node is Text {
    return node.nodeType === node.TEXT_NODE;
}

function isElement(node: Node): node is Element {
    return node.nodeType === node.ELEMENT_NODE;
}
