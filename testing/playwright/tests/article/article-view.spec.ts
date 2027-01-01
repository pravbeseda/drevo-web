import {
    test,
    expect,
    mockArticleShow,
    holdArticleShow,
    mockArticleCounts,
    mockArticleShowNotFound,
    mockArticleShowError,
    mockArticleVersion,
    bypassSsr,
} from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import { createArticleVersionDto, mockArticleViewData } from '../../mocks/articles';
import { ArticlePage } from '../../pages/article.page';

const ARTICLE_ID = 42;
const VERSION_ID = 99;
const ARTICLE = mockArticleViewData.single;
const VERSION = mockArticleViewData.version;

test.describe('Article view', () => {
    let article: ArticlePage;

    test.describe('Display', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            article = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await article.waitForReady();
        });

        test('shows article root element', async () => {
            await expect(article.root).toBeVisible();
        });

        test('shows article content tab by default', async () => {
            await expect(article.content).toBeVisible();
        });

        test('shows all 5 tab links', async () => {
            await expect(article.tabArticle).toBeVisible();
            await expect(article.tabNews).toBeVisible();
            await expect(article.tabForum).toBeVisible();
            await expect(article.tabHistory).toBeVisible();
            await expect(article.tabLinkedhere).toBeVisible();
        });
    });

    test.describe('Footnotes', () => {
        test('a link in a footnote leads to its article and takes the footnote along', async ({
            authenticatedPage: page,
        }) => {
            await mockArticleShow(
                page,
                ARTICLE_ID,
                createArticleVersionDto(
                    {
                        content:
                            '<p>Текст<a class="link-note" href="#fn1">1</a></p>' +
                            '<div id="fn1">См. <a href="/articles/43">другую статью</a></div>',
                    },
                    ARTICLE_ID,
                ),
            );
            await mockArticleShow(page, 43, createArticleVersionDto({}, 43));
            await bypassSsr(page, `**/articles/${ARTICLE_ID}`);
            article = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await article.waitForReady();
            await article.footnoteMarker('1').click();
            await expect(article.footnoteLabel).toHaveText('Сноска 1');

            await article.footnoteLink('/articles/43').click();

            await expect(page).toHaveURL(/\/articles\/43$/);
            await expect(article.content).toContainText('Содержимое статьи 43');
            await expect(article.footnoteLabel).toBeHidden();
        });

        test('a footnote opened while the next article loads goes with the article it belongs to', async ({
            authenticatedPage: page,
        }) => {
            await mockArticleShow(
                page,
                ARTICLE_ID,
                createArticleVersionDto(
                    {
                        content:
                            '<p><a href="/articles/43">Другая статья</a>, текст<a class="link-note" href="#fn1">1</a></p>' +
                            '<div id="fn1">Примечание</div>',
                    },
                    ARTICLE_ID,
                ),
            );
            await mockArticleShow(page, 43, createArticleVersionDto({}, 43));
            await mockArticleCounts(page, ARTICLE_ID, { news: 0, topics: 0 });
            await mockArticleCounts(page, 43, { news: 0, topics: 0 });
            const next = await holdArticleShow(page, 43);
            await bypassSsr(page, `**/articles/${ARTICLE_ID}`);
            article = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await article.waitForReady();
            await article.contentLink('/articles/43').click();
            await expect.poll(() => next.heldCount()).toBe(1);
            await article.footnoteMarker('1').click();
            await expect(article.footnoteLabel).toHaveText('Сноска 1');

            await next.release();

            await expect(article.content).toContainText('Содержимое статьи 43');
            await expect(article.footnoteLabel).toBeHidden();
        });
    });

    test.describe('Error states', () => {
        test('rejects a matrix address reached by an in-app link', async ({ authenticatedPage: page }) => {
            // The fresh-load case cannot reach this one: the router reuses the
            // resolver and the component when the merged params are unchanged,
            // which is exactly what a matrix value leaves them. The link comes
            // from article content, which is author-supplied, so this is also
            // how the address is reachable at all.
            const requestedIds: string[] = [];
            page.on('request', request => {
                const match = /\/api\/v2\/articles\/(\d+)$/.exec(new URL(request.url()).pathname);
                if (match) requestedIds.push(match[1]);
            });
            await mockArticleShow(
                page,
                5,
                createArticleVersionDto({
                    articleId: 5,
                    versionId: 50,
                    title: 'ВИФСАИДА',
                    content: '<p><a href="/articles/9;id=5">ГОЛГОФА</a></p>',
                }),
            );
            await mockArticleShow(page, 9, createArticleVersionDto({ articleId: 9, versionId: 90, title: 'ГОЛГОФА' }));
            article = new ArticlePage(page);
            await page.goto('/articles/5');
            await article.waitForReady();

            await article.contentLink('/articles/9;id=5').click();

            await expect(article.notFound).toBeVisible();
            await expect(article.root).toBeHidden();
            expect(requestedIds).toEqual(['5']);
        });

        test('shows the not-found state, without an error toast, for a non-existent article (404)', async ({
            authenticatedPage: page,
        }) => {
            await bypassSsr(page, '**/articles/999');
            await mockArticleShowNotFound(page, 999);
            article = new ArticlePage(page);
            await page.goto('/articles/999');

            await expect(article.notFound).toBeVisible();
            await expect(article.error).toBeHidden();
            await expect(article.root).toBeHidden();
            await expect(getNotification(page, 'error')).toHaveCount(0);
        });

        test('shows error for server failure (500)', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/articles/${ARTICLE_ID}`);
            await mockArticleShowError(page, ARTICLE_ID);
            article = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await article.waitForError();

            await expect(article.error).toBeVisible();
        });

        test('shows the not-found state for an invalid (non-numeric) article ID', async ({
            authenticatedPage: page,
        }) => {
            // Resolver guards isNaN before making HTTP call — no mock needed
            article = new ArticlePage(page);
            await page.goto('/articles/not-a-number');

            await expect(article.notFound).toBeVisible();
        });
    });

    test.describe('Version tab', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            article = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}`);
            await article.versionBanner.waitFor({ state: 'visible' });
        });

        test('shows version banner for specific version', async () => {
            await expect(article.versionBanner).toBeVisible();
        });

        test('displays author, date, and info in version banner', async () => {
            await expect(article.versionBanner).toContainText('Иван Петров');
            await expect(article.versionBanner).toContainText('20 марта 2025');
            await expect(article.versionBanner).toContainText('Исправлена опечатка');
        });

        test('shows link to current article version', async () => {
            const link = article.versionBannerCurrentLink;
            await expect(link).toBeVisible();
            await expect(link).toHaveAttribute('href', `/articles/${ARTICLE_ID}`);
        });

        test('leaves a version waiting for a moderator without the outdated warning', async () => {
            await expect(article.versionOutdatedWarning).toHaveCount(0);
        });
    });

    test('warns in the version banner that a newer version is approved, and leads to it', async ({
        authenticatedPage: page,
    }) => {
        await mockArticleShow(page, ARTICLE_ID, ARTICLE);
        await mockArticleVersion(page, VERSION_ID, {
            ...VERSION,
            version: { ...VERSION.version, moderation: 'approved' },
        });
        article = new ArticlePage(page);
        await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}`);

        await expect(article.versionOutdatedWarning).toContainText('Внимание, эта версия текста устарела!');
        await article.versionBannerCurrentLink.click();

        await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);
    });
});
