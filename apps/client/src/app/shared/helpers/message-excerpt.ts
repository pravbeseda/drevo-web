import { forumTextExcerpt } from './forum-text-excerpt';
import { htmlToLines } from './html-to-text';
import { ForumMessage } from '@drevo-web/shared';

/** The start of what the message's author wrote as one line, for a quote of it; empty when the message has no text. */
export function messageExcerpt(message: ForumMessage, document: Document): string {
    const text = htmlToLines(message.html, document);
    return text && forumTextExcerpt(text);
}
