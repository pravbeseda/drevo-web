import { QUOTE_ONLY_EXCERPT } from './draft-excerpt';
import { readLines } from './html-to-text';
import { ForumMessage } from '@drevo-web/shared';

/** A quote shows one line; the rest of a long message is never on screen. */
const EXCERPT_MAX_LENGTH = 200;

/** The start of the author's own words in a message as one line, for a quote of it; empty when it has no text. */
export function messageExcerpt(message: ForumMessage, document: Document): string {
    const lines = readLines(message.html, document);
    const ownText = lines
        .filter(line => line.depth === 0)
        .map(line => line.text)
        .join(' ');
    if (ownText) {
        return ownText.slice(0, EXCERPT_MAX_LENGTH);
    }
    return lines.length > 0 ? QUOTE_ONLY_EXCERPT : '';
}
