import { readPageText } from './page-text';
import { TextRange } from '@drevo-web/shared/places';

const MARK_CLASS = 'remark-mark';
const DRAFT_MARK_CLASS = 'remark-mark--draft';
const BADGE_CLASS = 'remark-badge';
const DRAFT_BADGE_CLASS = 'remark-badge--draft';

/** What the words of one remark are marked with. */
export interface MarkLook {
    /** Tells the marks of one remark from those of another. */
    readonly key: string;
    /** What the badge behind the words says. */
    readonly label: string;
    /** The same for a screen reader. */
    readonly title: string;
    readonly isDraft: boolean;
}

/**
 * Puts the words of one remark into `<mark>` elements, one for each text node they run through, and a
 * badge behind the first piece. The text that is read back stays the same: the badge has no text, its
 * label is drawn by the styles.
 */
export function paintMark(
    root: HTMLElement,
    pieces: readonly TextRange[],
    look: MarkLook,
    onBadgePressed: (key: string) => void,
): void {
    pieces.forEach((piece, index) => {
        const last = wrapPiece(root, piece, look);
        if (last && index === 0) {
            // The words are often a link, which goes on working: the badge stands outside it.
            (last.closest('a') ?? last).after(createBadge(root.ownerDocument, look, onBadgePressed));
        }
    });
}

export function clearMarks(root: HTMLElement): void {
    root.querySelectorAll(`.${BADGE_CLASS}`).forEach(badge => badge.remove());
    root.querySelectorAll(`.${MARK_CLASS}`).forEach(mark => mark.replaceWith(...mark.childNodes));
    root.normalize();
}

export function findMarks(root: HTMLElement, key: string): readonly HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>(`.${MARK_CLASS}`)].filter(mark => mark.dataset['key'] === key);
}

/** Answers the last of the marks. */
function wrapPiece(root: HTMLElement, { from, to }: TextRange, look: MarkLook): HTMLElement | undefined {
    let last: HTMLElement | undefined;
    // From the end, so that cutting a text node does not move what stands before it.
    for (const { node, offset, from: chunkFrom, length } of [...readPageText(root).chunks].reverse()) {
        const start = offset + Math.max(from - chunkFrom, 0);
        const end = offset + Math.min(to - chunkFrom, length);
        if (start < end && node.data.slice(start, end).trim()) {
            const mark = wrap(node, start, end, look);
            last ??= mark;
        }
    }
    return last;
}

function wrap(node: Text, start: number, end: number, { key, isDraft }: MarkLook): HTMLElement {
    const mark = node.ownerDocument.createElement('mark');
    mark.classList.add(MARK_CLASS);
    mark.classList.toggle(DRAFT_MARK_CLASS, isDraft);
    mark.dataset['key'] = key;

    node.splitText(end);
    const words = node.splitText(start);
    words.replaceWith(mark);
    mark.append(words);
    return mark;
}

function createBadge(
    document: Document,
    { key, label, title, isDraft }: MarkLook,
    onPressed: (key: string) => void,
): HTMLElement {
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.classList.add(BADGE_CLASS);
    badge.classList.toggle(DRAFT_BADGE_CLASS, isDraft);
    badge.dataset['label'] = label;
    badge.setAttribute('aria-label', title);
    badge.addEventListener('click', event => {
        event.stopPropagation();
        onPressed(key);
    });
    return badge;
}
