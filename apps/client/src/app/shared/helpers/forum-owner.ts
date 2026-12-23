import { NEWS_SECTION_ID } from '../../services/forum/forum-section-ids';
import { PageKind } from '@drevo-web/shared';

const ARTICLES_SECTION_ID = 'articles';

/** How a topic names the page it hangs off: a news item is told from an article by its section id. */
export function forumOwnerPrefix(sectionId: string): string {
    return sectionId === NEWS_SECTION_ID ? 'к новости' : 'к статье';
}

/** The kind of page a topic hangs off, told by its section id the same way. */
export function forumOwnerKind(sectionId: string): PageKind {
    return sectionId === NEWS_SECTION_ID ? 'news' : 'articles';
}

/** The forum section that holds the discussions of a page kind; the inverse of `forumOwnerKind`. */
export function forumSectionOf(kind: PageKind): string {
    return kind === 'news' ? NEWS_SECTION_ID : ARTICLES_SECTION_ID;
}
