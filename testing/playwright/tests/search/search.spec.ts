import {
    ARTICLES_LIST_RE,
    test,
    expect,
    mockArticlesApi,
    mockArticlesEmpty,
    mockArticleShow,
    holdArticleShow,
    mockArticleCounts,
    bypassSsr,
} from '../../fixtures';
import { createArticleVersionDto, mockArticleData, mockArticleViewData } from '../../mocks/articles';
import { ArticlePage } from '../../pages/article.page';
import { LayoutPage } from '../../pages/layout.page';
import { SearchPage } from '../../pages/search.page';

test.describe('Search modal', () => {
    test('opens search modal on button click', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await page.goto('/');
        const layout = new LayoutPage(page);
        await layout.waitForReady();

        await layout.openSearch();

        const search = new SearchPage(page);
        await expect(search.container).toBeVisible();
    });

    test('shows results after typing a query', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await page.goto('/');
        const layout = new LayoutPage(page);
        await layout.waitForReady();
        await layout.openSearch();
        const search = new SearchPage(page);

        const responsePromise = page.waitForResponse(r => ARTICLES_LIST_RE.test(r.url()) && r.url().includes('q='));
        await search.typeQuery('дерево');
        await responsePromise;

        await expect(search.results).toBeVisible();
        expect(await search.resultItems.count()).toBeGreaterThan(0);
    });

    test('goes on searching when the page that was loading arrives under it', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await mockArticleShow(
            page,
            42,
            createArticleVersionDto({ content: '<p><a href="/articles/43">Другая статья</a></p>' }, 42),
        );
        await mockArticleShow(page, 43, createArticleVersionDto({}, 43));
        await mockArticleCounts(page, 42, { news: 0, topics: 0 });
        await mockArticleCounts(page, 43, { news: 0, topics: 0 });
        const next = await holdArticleShow(page, 43);
        await bypassSsr(page, '**/articles/42');
        const article = new ArticlePage(page);
        const search = new SearchPage(page);
        await page.goto('/articles/42');
        await article.waitForReady();
        await article.contentLink('/articles/43').click();
        await expect.poll(() => next.heldCount()).toBe(1);
        await new LayoutPage(page).openSearch();
        await next.release();
        await expect(article.content).toContainText('Содержимое статьи 43');

        // A dialog on its way out is still in the page for a moment, but lives too short to send the query.
        const responsePromise = page.waitForResponse(r => ARTICLES_LIST_RE.test(r.url()) && r.url().includes('q='));
        await search.typeQuery('дерево');
        await responsePromise;

        await expect(search.results).toBeVisible();
    });

    test('shows no-results message when query has no matches', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await page.goto('/');
        const layout = new LayoutPage(page);
        await layout.waitForReady();
        await layout.openSearch();

        await mockArticlesEmpty(page);

        const search = new SearchPage(page);
        const responsePromise = page.waitForResponse(r => ARTICLES_LIST_RE.test(r.url()) && r.url().includes('q='));
        await search.typeQuery('несуществующий');
        await responsePromise;

        await expect(search.noResults).toBeVisible();
    });

    test('sends only one request for rapid typing (debounce)', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await page.goto('/');
        const layout = new LayoutPage(page);
        await layout.waitForReady();

        // Wait for the initial empty search triggered on modal open
        const initialResponsePromise = page.waitForResponse(ARTICLES_LIST_RE);
        await layout.openSearch();
        await initialResponsePromise;

        const search = new SearchPage(page);

        let searchCount = 0;
        page.on('request', req => {
            if (ARTICLES_LIST_RE.test(req.url()) && req.url().includes('q=')) {
                searchCount++;
            }
        });

        // Type multiple characters rapidly (within the 500ms debounce window)
        const responsePromise = page.waitForResponse(r => ARTICLES_LIST_RE.test(r.url()) && r.url().includes('q='));
        await search.typeQuerySlowly('дер');
        await responsePromise;

        expect(searchCount).toBe(1);
    });

    test('navigates to article and closes modal on result click', async ({ authenticatedPage: page }) => {
        await mockArticlesApi(page);
        await page.goto('/');
        const layout = new LayoutPage(page);
        await layout.waitForReady();
        await layout.openSearch();
        const search = new SearchPage(page);

        // Wait for initial results from empty query
        await page.waitForResponse(ARTICLES_LIST_RE);
        await expect(search.results).toBeVisible();

        // Mock the article page that will load after navigation
        const firstArticleId = mockArticleData.smallList[0].id;
        await mockArticleShow(page, firstArticleId, mockArticleViewData.single);

        await search.firstResult.click();

        await expect(page).toHaveURL(new RegExp(`/articles/${firstArticleId}`));
        await expect(search.container).toBeHidden();
    });
});
