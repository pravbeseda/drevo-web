/** The section of the discussions of the news; the topics of any other hang off an article or off nothing. */
export const NEWS_SECTION_ID = 'news';

/** The field of the forum's API that names the page a topic of the section hangs off. */
export function pageIdField(sectionId: string | undefined): 'articleId' | 'newsId' {
    return sectionId === NEWS_SECTION_ID ? 'newsId' : 'articleId';
}
