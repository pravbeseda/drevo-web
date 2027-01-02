import { TextChunk } from './page-text';
import { MarkLook } from './remark-surface';
import { TextRange } from '@drevo-web/shared/places';

export const MARK_TEST_ID = 'remark-mark';
const BADGE_TEST_ID = 'remark-badge';
const MARK_CLASS = 'remark-mark';
const DRAFT_MARK_CLASS = 'remark-mark--draft';
const BADGE_CLASS = 'remark-badge';
const DRAFT_BADGE_CLASS = 'remark-badge--draft';
const FOCUSED_CLASS = 'remark-mark--focused';
/** For a part of a mark whose badge stands behind another part. */
export const NO_BADGE = -1;

/**
 * Puts the words of one remark into `<mark>` elements, one for each text node they run through, and a
 * badge behind the piece `badgeAt`, the first one unless said otherwise. The text that is read back stays the same: the badge has no text, its
 * label is drawn by the styles. `readChunks` is asked anew for each piece: a mark cuts the text nodes.
 */
export function paintMark(
    readChunks: () => readonly TextChunk[],
    pieces: readonly TextRange[],
    look: MarkLook,
    onBadgePressed: (key: string) => void,
    badgeAt = 0,
): void {
    pieces.forEach((piece, index) => {
        const last = wrapPiece(readChunks(), piece, look);
        if (last && index === badgeAt) {
            // The words are often a link, which goes on working: the badge stands outside it.
            (last.closest('a') ?? last).after(createBadge(last.ownerDocument, look, onBadgePressed));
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

export function frameMarks(root: HTMLElement, key: string | undefined): void {
    root.querySelectorAll(`.${FOCUSED_CLASS}`).forEach(mark => mark.classList.remove(FOCUSED_CLASS));
    if (key !== undefined) {
        findMarks(root, key).forEach(mark => mark.classList.add(FOCUSED_CLASS));
    }
}

export function markClasses({ isDraft }: MarkLook, isFocused = false): readonly string[] {
    return [MARK_CLASS, ...(isDraft ? [DRAFT_MARK_CLASS] : []), ...(isFocused ? [FOCUSED_CLASS] : [])];
}

/** Answers the last of the marks. */
function wrapPiece(chunks: readonly TextChunk[], { from, to }: TextRange, look: MarkLook): HTMLElement | undefined {
    let last: HTMLElement | undefined;
    // From the end, so that cutting a text node does not move what stands before it.
    for (const { node, offset, from: chunkFrom, length } of [...chunks].reverse()) {
        const start = offset + Math.max(from - chunkFrom, 0);
        const end = offset + Math.min(to - chunkFrom, length);
        if (start < end && node.data.slice(start, end).trim()) {
            const mark = wrap(node, start, end, look);
            last ??= mark;
        }
    }
    return last;
}

function wrap(node: Text, start: number, end: number, look: MarkLook): HTMLElement {
    const mark = node.ownerDocument.createElement('mark');
    mark.classList.add(...markClasses(look));
    mark.dataset['key'] = look.key;
    mark.dataset['testid'] = MARK_TEST_ID;

    node.splitText(end);
    const words = node.splitText(start);
    words.replaceWith(mark);
    mark.append(words);
    return mark;
}

export function createBadge(
    document: Document,
    { key, label, title, isDraft }: MarkLook,
    onPressed: (key: string) => void,
): HTMLElement {
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.classList.add(BADGE_CLASS);
    badge.classList.toggle(DRAFT_BADGE_CLASS, isDraft);
    badge.dataset['label'] = label;
    badge.dataset['testid'] = BADGE_TEST_ID;
    badge.setAttribute('aria-label', title);
    badge.addEventListener('click', event => {
        event.stopPropagation();
        onPressed(key);
    });
    return badge;
}
