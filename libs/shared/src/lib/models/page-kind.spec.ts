import { REVIEW_TARGET, VERSIONS_SEGMENT } from './page-kind';

describe('REVIEW_TARGET', () => {
    it('names the review target of each page kind', () => {
        expect(REVIEW_TARGET).toEqual({ articles: 'article', news: 'news' });
    });
});

describe('VERSIONS_SEGMENT', () => {
    it('names the versions of each page kind in the v2 routes', () => {
        expect(VERSIONS_SEGMENT).toEqual({ articles: 'article-versions', news: 'news-versions' });
    });
});
