import { ReviewTarget } from './review';

/**
 * Which kind of wiki page a version belongs to. The value is the route segment
 * of the pages, here (`/articles/:id`, `/news/:id`) and in the backend
 * (`/api/v2/articles/...`, and `/api/articles/...` of the v1 writes); the
 * versions have segments of their own in `/api/v2/`.
 */
export type PageKind = 'articles' | 'news';

/** How the backend names one page of each kind: the target of a people's review, the `kind` of a preview. */
export const REVIEW_TARGET: Readonly<Record<PageKind, ReviewTarget>> = {
    articles: 'article',
    news: 'news',
};

/** The route segment of the versions of each page kind in `/api/v2/`. */
export const VERSIONS_SEGMENT: Readonly<Record<PageKind, string>> = {
    articles: 'article-versions',
    news: 'news-versions',
};
