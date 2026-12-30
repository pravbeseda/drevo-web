import {
    apiError,
    apiSuccess,
    createCalendarYearDto,
    createInworkItemDto,
    createPicturePendingDto,
    createPicturesListResponse,
    createUserProfileDto,
    mockPictureData,
    mockUsers,
} from '../mocks';
import {
    createArticleHistoryResponse,
    createArticlesSearchResponse,
    createModerationResponseDto,
    createCreateArticleResponseDto,
    createSaveArticleVersionResponseDto,
    mockArticleData,
    mockArticleEditData,
    mockArticleViewData,
    mockDiffData,
} from '../mocks/articles';
import { createForumTopicListResponse, mockForumSections } from '../mocks/forum';
import { createLinkedHereResponse } from '../mocks/linked-here';
import { mockNewsTopics } from '../mocks/news';
import {
    ArticleCountsDto,
    ArticleHistoryResponseDto,
    ArticleLinkedHereResponseDto,
    ArticleSearchResponseDto,
    ArticleVersionDto,
    CalendarYearDto,
    CreateArticleResponseDto,
    EditCheckResponseDto,
    ForumPostedMessageDto,
    ForumReadStateDto,
    ForumSectionDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
    HistoryCountsDto,
    InworkItemDto,
    ModerationResponseDto,
    NewsListResponseDto,
    NewsListSource,
    NewsMetaResponseDto,
    NewsTopicDto,
    PictureDto,
    PicturePendingDto,
    PicturePendingListResponseDto,
    PicturesListResponseDto,
    ReviewDto,
    ReviewSummaryDto,
    SaveArticleVersionResponseDto,
    User,
    UserProfileDto,
    VersionPairsResponseDto,
} from '@drevo-web/shared';
import { Page, Request, Route } from '@playwright/test';

/**
 * Bypass SSR for a specific route pattern by serving a client-only HTML shell.
 * Use this when testing error states on SSR-enabled routes, since page.route()
 * only intercepts browser-level requests (not server-side HTTP calls from SSR).
 */
export async function bypassSsr(page: Page, urlPattern: string): Promise<void> {
    await page.route(urlPattern, async (route, request) => {
        if (request.resourceType() === 'document') {
            const baseUrl = new URL(request.url()).origin;
            const response = await route.fetch({ url: baseUrl });
            await route.fulfill({ response });
        } else {
            await route.fallback();
        }
    });
}

/** Mock auth endpoints for an authenticated user */
export async function mockAuthApi(page: Page, user: User = mockUsers.authenticated): Promise<void> {
    await page.route('**/api/auth/me', route =>
        route.fulfill({
            json: apiSuccess({ isAuthenticated: true, user }),
        }),
    );

    await page.route('**/api/auth/csrf', route =>
        route.fulfill({
            json: apiSuccess({ csrfToken: 'test-csrf-token' }),
        }),
    );

    await page.route('**/api/auth/logout', route => route.fulfill({ json: apiSuccess(undefined) }));

    await mockSidebarCounts(page);
    await mockEditCheck(page);
}

/**
 * Mock GET /api/{kind}/edit-check — what every editor route asks before it opens.
 * A later call overrides the default a signed-in page starts with.
 */
export async function mockEditCheck(page: Page, verdict: EditCheckResponseDto = { allowed: true }): Promise<void> {
    await page.route('**/api/*/edit-check**', route => route.fulfill({ json: apiSuccess(verdict) }));
}

/** The sidebar loads these for a signed-in user on every page; a 401 from the real backend would log them out. */
async function mockSidebarCounts(page: Page): Promise<void> {
    await mockHistoryCounts(page);
    await mockForumUnreadCount(page, 0);
}

/** Mock auth endpoints for an unauthenticated user */
export async function mockUnauthenticatedApi(page: Page): Promise<void> {
    await page.route('**/api/auth/me', route =>
        route.fulfill({
            json: apiSuccess({ isAuthenticated: false }),
        }),
    );

    await page.route('**/api/auth/csrf', route =>
        route.fulfill({
            json: apiSuccess({ csrfToken: 'test-csrf-token' }),
        }),
    );
}

/** Mock POST /api/auth/login — successful login returning the given user */
export async function mockLoginSuccess(page: Page, user: User = mockUsers.authenticated): Promise<void> {
    await page.route('**/api/auth/login', route =>
        route.fulfill({
            json: apiSuccess({ isAuthenticated: true, user, csrfToken: 'new-csrf-token' }),
        }),
    );

    // Update /api/auth/me to return authenticated state after login
    await page.unroute('**/api/auth/me');
    await page.route('**/api/auth/me', route =>
        route.fulfill({
            json: apiSuccess({ isAuthenticated: true, user }),
        }),
    );

    await mockSidebarCounts(page);
}

/** Mock POST /api/auth/login — failed login with error code */
export async function mockLoginError(page: Page, status: number, message: string, errorCode?: string): Promise<void> {
    await page.route('**/api/auth/login', route =>
        route.fulfill({
            status,
            json: apiError(message, errorCode),
        }),
    );
}

/** Mock POST /api/auth/logout — server error (logout still clears local state) */
export async function mockLogoutError(page: Page, status = 500): Promise<void> {
    await page.unroute('**/api/auth/logout');
    await page.route('**/api/auth/logout', route =>
        route.fulfill({
            status,
            json: apiError('Internal server error'),
        }),
    );
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

/** Regex matching GET /api/pictures (with or without query params), but NOT /api/pictures/:id */
const PICTURES_LIST_RE = /\/api\/pictures(\?.*)?$/;

/** Mock GET /api/pictures — paginated list */
export async function mockPicturesApi(
    page: Page,
    response: PicturesListResponseDto = createPicturesListResponse(mockPictureData.fullPage),
): Promise<void> {
    await page.route(PICTURES_LIST_RE, route => route.fulfill({ json: apiSuccess(response) }));
}

/** Mock GET /api/pictures — empty list */
export async function mockPicturesEmpty(page: Page): Promise<void> {
    const empty = createPicturesListResponse([]);
    await mockPicturesApi(page, empty);
}

/** Mock GET /api/pictures — server error */
export async function mockPicturesError(page: Page, status = 500): Promise<void> {
    await page.route(PICTURES_LIST_RE, route => route.fulfill({ status, json: apiError('Internal server error') }));
}

/** Mock GET /api/pictures with search — returns filtered subset or custom response */
export async function mockPicturesSearch(page: Page, response: PicturesListResponseDto): Promise<void> {
    await page.unroute(PICTURES_LIST_RE);
    await page.route(PICTURES_LIST_RE, route => route.fulfill({ json: apiSuccess(response) }));
}

/** Mock GET /api/pictures/:id — single picture detail */
export async function mockPictureDetail(
    page: Page,
    id: number,
    picture: PictureDto = mockPictureData.single,
): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ json: apiSuccess(picture) });
    });
}

/** Mock GET /api/pictures/:id — 404 */
export async function mockPictureNotFound(page: Page, id: number): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ status: 404, json: apiError('Picture not found') });
    });
}

/** Mock GET /api/pictures/:id — server error */
export async function mockPictureDetailError(page: Page, id: number, status = 500): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ status, json: apiError('Internal server error') });
    });
}

/** Mock GET /api/pictures/:id/articles */
export async function mockPictureArticles(
    page: Page,
    pictureId: number,
    articles = mockPictureData.articles,
): Promise<void> {
    await page.route(`**/api/pictures/${pictureId}/articles`, route =>
        route.fulfill({ json: apiSuccess({ items: articles }) }),
    );
}

/** Mock GET /api/pictures/:id/pending */
export async function mockPicturePending(
    page: Page,
    pictureId: number,
    pending: readonly PicturePendingDto[] = [],
): Promise<void> {
    await page.route(`**/api/pictures/${pictureId}/pending`, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ json: apiSuccess({ items: pending }) });
    });
}

const PICTURES_PENDING_LIST_RE = /\/api\/pictures\/pending(\?.*)?$/;

/** Mock GET /api/pictures/pending — global pending list */
export async function mockPicturesPendingList(page: Page, items: readonly PicturePendingDto[] = []): Promise<void> {
    const response: PicturePendingListResponseDto = {
        items,
        total: items.length,
        page: 1,
        pageSize: 200,
        totalPages: items.length > 0 ? 1 : 0,
    };
    await page.route(PICTURES_PENDING_LIST_RE, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

/** Mock GET /api/pictures/pending — empty list */
export async function mockPicturesPendingEmpty(page: Page): Promise<void> {
    await mockPicturesPendingList(page, []);
}

/** Mock GET /api/pictures/pending — server error */
export async function mockPicturesPendingError(page: Page, status = 500): Promise<void> {
    await page.route(PICTURES_PENDING_LIST_RE, route => {
        const method = route.request().method();
        if (method !== 'GET') return route.fallback();
        return route.fulfill({ status, json: apiError('Internal server error') });
    });
}

/** Mock PATCH /api/pictures/:id — direct edit (moderator response) */
export async function mockPictureUpdate(page: Page, id: number, updatedPicture: PictureDto): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'PATCH') return route.fallback();
        return route.fulfill({ json: apiSuccess(updatedPicture) });
    });
}

/** Mock PATCH /api/pictures/:id — returns pending (regular user) */
export async function mockPictureUpdatePending(page: Page, id: number): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'PATCH') return route.fallback();
        const pending = createPicturePendingDto({ pp_pic_id: id, pp_title: 'New title', pic_title: 'Old title' });
        return route.fulfill({ json: apiSuccess(pending) });
    });
}

/** Mock POST /api/pictures/:id/file — file replacement (moderator, direct edit) */
export async function mockPictureReplaceFile(page: Page, id: number, updatedPicture: PictureDto): Promise<void> {
    await page.route(`**/api/pictures/${id}/file`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(updatedPicture) });
    });
}

/** Mock POST /api/pictures/:id/file — file replacement returns pending (regular user) */
export async function mockPictureReplaceFilePending(page: Page, id: number): Promise<void> {
    await page.route(`**/api/pictures/${id}/file`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        const pending = createPicturePendingDto({
            pp_pic_id: id,
            pp_type: 'edit_both',
            pp_title: 'Updated title',
            pic_title: 'Old title',
        });
        return route.fulfill({ json: apiSuccess(pending) });
    });
}

/** Mock POST /api/pictures/:id/file — server error */
export async function mockPictureReplaceFileError(page: Page, id: number, status = 500): Promise<void> {
    await page.route(`**/api/pictures/${id}/file`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ status, json: apiError('Upload failed') });
    });
}

/** Mock DELETE /api/pictures/:id — successful deletion (moderator) */
export async function mockPictureDelete(page: Page, id: number, picture: PictureDto): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'DELETE') return route.fallback();
        return route.fulfill({ json: apiSuccess(picture) });
    });
}

/** Mock DELETE /api/pictures/:id — pending deletion (regular user) */
export async function mockPictureDeletePending(page: Page, id: number): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'DELETE') return route.fallback();
        const pending = createPicturePendingDto({ pp_pic_id: id, pp_type: 'delete', pp_title: null });
        return route.fulfill({ json: apiSuccess(pending) });
    });
}

/** Mock DELETE /api/pictures/:id — 409 conflict (picture used in articles) */
export async function mockPictureDeleteConflict(page: Page, id: number): Promise<void> {
    await page.route(`**/api/pictures/${id}`, route => {
        const method = route.request().method();
        if (method !== 'DELETE') return route.fallback();
        return route.fulfill({
            status: 409,
            json: apiError('Иллюстрация используется в статьях'),
        });
    });
}

/** Mock POST /api/pictures/pending/:id/cancel */
export async function mockPictureCancelPending(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/cancel`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(null) });
    });
}

/** Mock POST /api/pictures/pending/:id/approve */
export async function mockPictureApprovePending(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/approve`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(null) });
    });
}

/** Mock POST /api/pictures/pending/:id/reject */
export async function mockPictureRejectPending(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/reject`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(null) });
    });
}

/** Mock POST /api/pictures/pending/:id/cancel returning 404 */
export async function mockPictureCancelPendingNotFound(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/cancel`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ status: 404, json: apiError('Not found') });
    });
}

/** Mock POST /api/pictures/pending/:id/approve returning 404 */
export async function mockPictureApprovePendingNotFound(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/approve`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ status: 404, json: apiError('Not found') });
    });
}

/** Mock POST /api/pictures/pending/:id/reject returning 404 */
export async function mockPictureRejectPendingNotFound(page: Page, pendingId: number): Promise<void> {
    await page.route(`**/api/pictures/pending/${pendingId}/reject`, route => {
        const method = route.request().method();
        if (method !== 'POST') return route.fallback();
        return route.fulfill({ status: 404, json: apiError('Not found') });
    });
}

/** Mock /images/**\/*.jpg — return a 1x1 transparent PNG placeholder (covers thumbs, full, pending) */
export async function mockPictureImages(page: Page): Promise<void> {
    // 1x1 transparent PNG
    const pixel = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAABJRU5ErkJggg==',
        'base64',
    );
    await page.route(/\/images\/.+\.jpg(\?.*)?$/, route => route.fulfill({ body: pixel, contentType: 'image/png' }));
}

/** Hold back the images matching the pattern until `release`; needs `mockPictureImages` to answer them then */
export async function holdPictureImages(
    page: Page,
    url: RegExp,
): Promise<{ readonly heldCount: () => number; readonly release: () => Promise<void> }> {
    const held = new Set<Route>();
    let released = false;
    await page.route(url, route => {
        if (released) {
            return route.fallback();
        }
        held.add(route);
        return undefined;
    });
    return {
        heldCount: () => held.size,
        release: async () => {
            released = true;
            await Promise.all([...held].map(route => route.fallback()));
        },
    };
}

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

/** Mock GET /api/articles/search — returns paginated articles list */
export async function mockArticlesApi(
    page: Page,
    response: ArticleSearchResponseDto = createArticlesSearchResponse(mockArticleData.smallList),
): Promise<void> {
    await page.route('**/api/articles/search**', route => route.fulfill({ json: apiSuccess(response) }));
}

/** Mock GET /api/articles/search — empty list */
export async function mockArticlesEmpty(page: Page): Promise<void> {
    await mockArticlesApi(page, createArticlesSearchResponse([]));
}

/** Mock GET /api/articles/show/:id — single article for the article page */
export async function mockArticleShow(
    page: Page,
    id: number,
    data: ArticleVersionDto = mockArticleViewData.single,
): Promise<void> {
    await page.route(`**/api/articles/show/${id}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock GET /api/articles/show/:id — 404 not found */
export async function mockArticleShowNotFound(page: Page, id: number): Promise<void> {
    await page.route(`**/api/articles/show/${id}`, route =>
        route.fulfill({ status: 404, json: apiError('Article not found') }),
    );
}

/** Mock POST /api/articles/:id/rename — success */
export async function mockArticleRename(
    page: Page,
    id: number,
    newTitle: string,
    oldTitle = 'Old Title',
): Promise<void> {
    await page.route(`**/api/articles/${id}/rename`, route =>
        route.fulfill({ json: apiSuccess({ articleId: id, title: newTitle, oldTitle }) }),
    );
}

/** Mock POST /api/articles/:id/rename — title already exists (409) */
export async function mockArticleRenameConflict(page: Page, id: number): Promise<void> {
    await page.route(`**/api/articles/${id}/rename`, route =>
        route.fulfill({ status: 409, json: apiError('Title already exists', 'TITLE_ALREADY_EXISTS') }),
    );
}

/** Mock POST /api/articles/:id/rename — validation error (400) with server message */
export async function mockArticleRenameValidationError(page: Page, id: number, message: string): Promise<void> {
    await page.route(`**/api/articles/${id}/rename`, route =>
        route.fulfill({ status: 400, json: apiError(message, 'VALIDATION_ERROR') }),
    );
}

/** Mock GET /api/articles/show/:id — server error */
export async function mockArticleShowError(page: Page, id: number, status = 500): Promise<void> {
    await page.route(`**/api/articles/show/${id}`, route =>
        route.fulfill({ status, json: apiError('Internal server error') }),
    );
}

/** Mock GET /api/articles/version-show/:versionId */
export async function mockArticleVersionShow(
    page: Page,
    versionId: number,
    data: ArticleVersionDto = mockArticleViewData.version,
): Promise<void> {
    await page.route(`**/api/articles/version-show/${versionId}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock GET /api/articles/history for a specific article */
export async function mockArticleHistory(
    page: Page,
    articleId: number,
    response: ArticleHistoryResponseDto = createArticleHistoryResponse(mockArticleViewData.historyItems),
): Promise<void> {
    await page.route('**/api/articles/history**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('articleId') === String(articleId)) {
            return route.fulfill({ json: apiSuccess(response) });
        }
        return route.fallback();
    });
}

/** Mock GET /api/articles/history for a specific article — server error */
export async function mockArticleHistoryError(page: Page, articleId: number, status = 500): Promise<void> {
    await page.route('**/api/articles/history**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('articleId') === String(articleId)) {
            return route.fulfill({ status, json: apiError('Internal server error') });
        }
        return route.fallback();
    });
}

/**
 * Mock GET /api/articles/linkedhere — paginated linked-here list.
 *
 * Pass either a static response, or a function receiving (query, page) and returning the response —
 * lets tests serve different pages/filters from a single mock setup.
 */
export async function mockLinkedHereApi(
    page: Page,
    response:
        | ArticleLinkedHereResponseDto
        | ((query: string, pageNumber: number) => ArticleLinkedHereResponseDto) = createLinkedHereResponse([]),
): Promise<void> {
    await page.route('**/api/articles/linkedhere**', route => {
        const url = new URL(route.request().url());
        const query = url.searchParams.get('q') ?? '';
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        const body = typeof response === 'function' ? response(query, pageNumber) : response;
        return route.fulfill({ json: apiSuccess(body) });
    });
}

function isLinkedHerePage(url: string, query: string, pageNumber: number): boolean {
    const { pathname, searchParams } = new URL(url);
    return (
        pathname.endsWith('/api/articles/linkedhere') &&
        (searchParams.get('q') ?? '') === query &&
        Number(searchParams.get('page') ?? '1') === pageNumber
    );
}

/** Leave one «linked here» page unanswered, so it stays loading for the rest of the test; register after `mockLinkedHereApi` */
export async function holdLinkedHerePage(page: Page, query: string, pageNumber: number): Promise<void> {
    await page.route('**/api/articles/linkedhere**', route =>
        isLinkedHerePage(route.request().url(), query, pageNumber) ? undefined : route.fallback(),
    );
}

/** Resolves once the tab asks for the given page of the given filter */
export function waitForLinkedHerePage(page: Page, query: string, pageNumber: number): Promise<Request> {
    return page.waitForRequest(request => isLinkedHerePage(request.url(), query, pageNumber));
}

/** Answers with the RFC 9457 problem a `/api/v2/` failure carries. */
function fulfillProblem(route: Route, status: number, title: string, details: object = {}): Promise<void> {
    return route.fulfill({
        status,
        contentType: 'application/problem+json',
        body: JSON.stringify({ type: 'about:blank', title, status, ...details }),
    });
}

/** Matches GET /api/v2/forum/topics (with or without query params), but NOT /api/v2/forum/topics/:id */
const FORUM_TOPICS_LIST_RE = /\/api\/v2\/forum\/topics(\?.*)?$/;

/**
 * Mock GET /api/v2/forum/topics — the topic list of a forum section.
 *
 * The article's discussion tab asks for its own section (`section=articles`,
 * `articleId=<article id>`), and the forum pages ask for theirs; both are served
 * from here.
 */
export async function mockForumTopicsApi(
    page: Page,
    response: ForumTopicListResponseDto = createForumTopicListResponse([]),
): Promise<void> {
    await page.route(FORUM_TOPICS_LIST_RE, route => route.fulfill({ json: response }));
}

/** What the paged mock answers: a page of the list, or the server failing that request. */
export type ForumTopicListReply = ForumTopicListResponseDto | 'server-error';

/** Mock GET /api/v2/forum/topics — answers each request with the page it asks for */
export async function mockForumTopicsPagedApi(
    page: Page,
    respond: (requestedPage: number) => ForumTopicListReply | Promise<ForumTopicListReply>,
): Promise<void> {
    await page.route(FORUM_TOPICS_LIST_RE, async route => {
        const requestedPage = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
        const reply = await respond(requestedPage);
        await (reply === 'server-error'
            ? fulfillProblem(route, 500, 'Internal Server Error')
            : route.fulfill({ json: reply }));
    });
}

/** Mock GET /api/v2/forum/topics — the 400 the backend answers for a section that is not in its table */
export async function mockForumTopicsUnknownSection(page: Page): Promise<void> {
    await page.route(FORUM_TOPICS_LIST_RE, route => fulfillProblem(route, 400, 'Bad Request'));
}

/** Matches GET /api/v2/forum/sections (with or without query params) */
const FORUM_SECTIONS_RE = /\/api\/v2\/forum\/sections(\?.*)?$/;

/** Mock GET /api/v2/forum/sections — the sections the forum's front page lists */
export async function mockForumSectionsApi(
    page: Page,
    sections: readonly ForumSectionDto[] = mockForumSections,
): Promise<void> {
    await page.route(FORUM_SECTIONS_RE, route => route.fulfill({ json: { items: sections } }));
}

/**
 * Matches GET /api/v2/forum/topics/:id for one id — anchored, so that the list
 * endpoint one path segment up is never swallowed by it.
 */
function forumTopicRe(id: number): RegExp {
    return new RegExp(`/api/v2/forum/topics/${id}(\\?.*)?$`);
}

/** Mock GET /api/v2/forum/topics/:id — a topic and a page of its messages */
export async function mockForumTopicApi(page: Page, id: number, response: ForumTopicPageDto): Promise<void> {
    await page.route(forumTopicRe(id), route => route.fulfill({ json: response }));
}

/** The page a topic request asks for — `anchor` overrides `page` on the backend. */
interface ForumTopicPageRequest {
    readonly page: number | undefined;
    readonly anchor: number | undefined;
}

/** Mock GET /api/v2/forum/topics/:id — answers each request with the page it asks for */
export async function mockForumTopicPagedApi(
    page: Page,
    id: number,
    respond: (request: ForumTopicPageRequest) => ForumTopicPageDto | Promise<ForumTopicPageDto>,
): Promise<void> {
    await page.route(forumTopicRe(id), async route => {
        const params = new URL(route.request().url()).searchParams;
        const number = (name: string): number | undefined => {
            const value = params.get(name);
            return value === null ? undefined : Number(value);
        };
        await route.fulfill({ json: await respond({ page: number('page'), anchor: number('anchor') }) });
    });
}

/** The field errors a refused forum post answers with, keyed by the request's field names. */
export type ForumFieldErrors = Readonly<Record<string, readonly string[]>>;

/** Answers a forum post as the backend does: 201 with what was posted (200 for an edit), 422 when its rules refuse it. */
function fulfillForumPost(
    route: Route,
    reply: ForumPostedMessageDto | { readonly refused: ForumFieldErrors },
    status = 201,
): Promise<void> {
    return 'refused' in reply
        ? fulfillProblem(route, 422, 'The forum refused the post', {
              type: 'https://drevo-info.ru/problems/forum-post-refused',
              errors: reply.refused,
          })
        : route.fulfill({ status, json: reply });
}

/** Mock POST /api/v2/forum/topics */
export async function mockForumCreateTopicApi(
    page: Page,
    reply: ForumPostedMessageDto | { readonly refused: ForumFieldErrors },
): Promise<void> {
    await page.route(/\/api\/v2\/forum\/topics$/, route =>
        route.request().method() === 'POST' ? fulfillForumPost(route, reply) : route.fallback(),
    );
}

/** Mock POST /api/v2/forum/topics/:id/messages */
export async function mockForumReplyApi(
    page: Page,
    topicId: number,
    reply: ForumPostedMessageDto | { readonly refused: ForumFieldErrors },
): Promise<void> {
    await page.route(new RegExp(`/api/v2/forum/topics/${topicId}/messages$`), route =>
        route.request().method() === 'POST' ? fulfillForumPost(route, reply) : route.fallback(),
    );
}

/** Mock GET /api/v2/forum/messages/:id/source — the markup an edit of a reply starts from */
export async function mockForumMessageSourceApi(page: Page, messageId: number, text: string): Promise<void> {
    await page.route(new RegExp(`/api/v2/forum/messages/${messageId}/source$`), route =>
        route.fulfill({ json: { title: null, text } }),
    );
}

/** Mock PATCH /api/v2/forum/messages/:id */
export async function mockForumEditMessageApi(
    page: Page,
    messageId: number,
    reply: ForumPostedMessageDto | { readonly refused: ForumFieldErrors },
): Promise<void> {
    await page.route(new RegExp(`/api/v2/forum/messages/${messageId}$`), route =>
        route.request().method() === 'PATCH' ? fulfillForumPost(route, reply, 200) : route.fallback(),
    );
}

/** Mock DELETE /api/v2/forum/messages/:id */
export async function mockForumDeleteMessageApi(page: Page, messageId: number): Promise<void> {
    await page.route(new RegExp(`/api/v2/forum/messages/${messageId}$`), route =>
        route.request().method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fallback(),
    );
}

/**
 * Mock PUT /api/v2/forum/topics/:id/read — answers every report with `reply`
 * and hands back the message ids reported, in order.
 */
export async function mockForumMarkReadApi(
    page: Page,
    topicId: number,
    reply: ForumReadStateDto,
): Promise<readonly number[]> {
    const reported: number[] = [];
    await page.route(new RegExp(`/api/v2/forum/topics/${topicId}/read$`), route => {
        if (route.request().method() !== 'PUT') return route.fallback();
        reported.push((route.request().postDataJSON() as { lastMessageId: number }).lastMessageId);
        return route.fulfill({ json: reply });
    });
    return reported;
}

/** Mock GET /api/v2/forum/topics/:id — 404 */
export async function mockForumTopicNotFound(page: Page, id: number): Promise<void> {
    await page.route(forumTopicRe(id), route => fulfillProblem(route, 404, 'Not Found'));
}

/** Matches GET /api/v2/forum/messages/:id for one id */
function forumMessageRe(id: number): RegExp {
    return new RegExp(`/api/v2/forum/messages/${id}(\\?.*)?$`);
}

/** Mock GET /api/v2/forum/messages/:id — the topic the message belongs to */
export async function mockForumMessageTopicApi(page: Page, messageId: number, topicId: number): Promise<void> {
    await page.route(forumMessageRe(messageId), route => route.fulfill({ json: { topicId } }));
}

/** Mock GET /api/v2/forum/messages/:id — 404 */
export async function mockForumMessageNotFound(page: Page, messageId: number): Promise<void> {
    await page.route(forumMessageRe(messageId), route => fulfillProblem(route, 404, 'Not Found'));
}

/** Mock GET /api/v2/forum/messages/:id — 500 */
export async function mockForumMessageServerError(page: Page, messageId: number): Promise<void> {
    await page.route(forumMessageRe(messageId), route => fulfillProblem(route, 500, 'Internal Server Error'));
}

// ---------------------------------------------------------------------------
// Article edit
// ---------------------------------------------------------------------------

/** Mock GET /api/articles/version/:versionId — for the edit route resolver */
export async function mockArticleVersion(
    page: Page,
    versionId: number,
    data: ArticleVersionDto = mockArticleEditData.version,
): Promise<void> {
    await page.route(`**/api/articles/version/${versionId}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock GET /api/articles/find — article resolved by title */
export async function mockArticleFindFound(page: Page, title: string, articleId: number): Promise<void> {
    await page.route('**/api/articles/find**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('title') !== title) return route.fallback();
        return route.fulfill({ json: apiSuccess({ found: true, articleId }) });
    });
}

/** Mock GET /api/articles/find — article does not exist yet */
export async function mockArticleFindMissing(
    page: Page,
    title: string,
    options: { canCreate?: boolean; reason?: string } = {},
): Promise<void> {
    const { canCreate = true, reason } = options;
    await page.route('**/api/articles/find**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('title') !== title) return route.fallback();
        return route.fulfill({ json: apiSuccess({ found: false, canCreate, ...(reason ? { reason } : {}) }) });
    });
}

/**
 * Mock GET /api/articles/find — first call reports the title as creatable, later
 * calls deny it (simulates canCreate flipping to false between the placeholder
 * load and the editor re-check).
 */
export async function mockArticleFindCreatableThenDenied(page: Page, title: string, reason: string): Promise<void> {
    let calls = 0;
    await page.route('**/api/articles/find**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('title') !== title) return route.fallback();
        calls += 1;
        const canCreate = calls === 1;
        return route.fulfill({
            json: apiSuccess({ found: false, canCreate, ...(canCreate ? {} : { reason }) }),
        });
    });
}

/**
 * Mock GET /api/articles/find — first call reports the title as creatable, later
 * calls fail with a server error (simulates the edit re-check failing after the
 * placeholder loaded, e.g. a transient network/5xx during create).
 */
export async function mockArticleFindCreatableThenError(page: Page, title: string, status = 500): Promise<void> {
    let calls = 0;
    await page.route('**/api/articles/find**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('title') !== title) return route.fallback();
        calls += 1;
        if (calls === 1) {
            return route.fulfill({ json: apiSuccess({ found: false, canCreate: true }) });
        }
        return route.fulfill({ status, json: apiError('Internal server error') });
    });
}

/** Mock POST /api/articles/create — success */
export async function mockArticleCreate(
    page: Page,
    response: CreateArticleResponseDto = createCreateArticleResponseDto(),
): Promise<void> {
    await page.route('**/api/articles/create', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

/** Mock POST /api/articles/create — 409 duplicate title */
export async function mockArticleCreateDuplicate(page: Page, articleId: number): Promise<void> {
    await page.route('**/api/articles/create', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({
            status: 409,
            json: {
                success: false,
                error: 'Статья с таким названием уже существует',
                errorCode: 'DUPLICATE_TITLE',
                data: { articleId },
            },
        });
    });
}

/** Mock POST /api/articles/save — success */
export async function mockArticleSave(
    page: Page,
    response: SaveArticleVersionResponseDto = createSaveArticleVersionResponseDto(),
): Promise<void> {
    await page.route('**/api/articles/save', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

/** Mock POST /api/articles/save — error */
export async function mockArticleSaveError(page: Page, status: number, message?: string): Promise<void> {
    await page.route('**/api/articles/save', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ status, json: apiError(message ?? 'Internal server error') });
    });
}

/** Mock POST /api/articles/preview — success, returns formatted HTML */
export async function mockArticlePreview(page: Page, html = '<p>Отформатированный текст</p>'): Promise<void> {
    await page.route('**/api/articles/preview', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess({ content: html }) });
    });
}

/** Mock POST /api/articles/preview — error */
export async function mockArticlePreviewError(page: Page, status = 500): Promise<void> {
    await page.route('**/api/articles/preview', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ status, json: apiError('Internal server error') });
    });
}

/** Mock POST /api/articles/moderate — success */
export async function mockArticleModerate(
    page: Page,
    response: ModerationResponseDto = createModerationResponseDto(),
): Promise<void> {
    await page.route('**/api/articles/moderate', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

// ---------------------------------------------------------------------------
// Inwork
// ---------------------------------------------------------------------------

/** Mock GET /api/inwork/check — returns optional current editor */
export async function mockInworkCheck(page: Page, editor?: string): Promise<void> {
    await page.route('**/api/inwork/check**', route => route.fulfill({ json: apiSuccess({ editor }) }));
}

/** Mock POST /api/inwork/mark — success (no-op response) */
export async function mockInworkMark(page: Page): Promise<void> {
    await page.route('**/api/inwork/mark', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(undefined) });
    });
}

/** Mock POST /api/inwork/clear — success (no-op response) */
export async function mockInworkClear(page: Page): Promise<void> {
    await page.route('**/api/inwork/clear', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(undefined) });
    });
}

/** Mock GET /api/inwork/list — returns currently edited articles */
export async function mockInworkList(
    page: Page,
    items: readonly InworkItemDto[] = [createInworkItemDto()],
): Promise<void> {
    await page.unroute('**/api/inwork/list').catch(() => undefined);
    await page.route('**/api/inwork/list', route => {
        if (route.request().method() !== 'GET') return route.fallback();
        return route.fulfill({ json: apiSuccess(items) });
    });
}

// ---------------------------------------------------------------------------
// History (global)
// ---------------------------------------------------------------------------

/** Mock GET /api/articles/history — returns all items (no articleId filter) */
export async function mockGlobalHistory(
    page: Page,
    response: ArticleHistoryResponseDto = createArticleHistoryResponse([...mockArticleViewData.historyItems]),
): Promise<void> {
    await mockInworkList(page, []);
    await page.route('**/api/articles/history**', route => route.fulfill({ json: apiSuccess(response) }));
}

/** Mock GET /api/articles/history — answers each request with the page it asks for */
export async function mockGlobalHistoryPaged(
    page: Page,
    respond: (requestedPage: number) => ArticleHistoryResponseDto,
): Promise<void> {
    await mockInworkList(page, []);
    await page.route('**/api/articles/history**', route => {
        const requestedPage = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
        return route.fulfill({ json: apiSuccess(respond(requestedPage)) });
    });
}

/** Mock GET /api/articles/history — server error */
export async function mockGlobalHistoryError(page: Page, status = 500): Promise<void> {
    await mockInworkList(page, []);
    await page.route('**/api/articles/history**', route =>
        route.fulfill({ status, json: apiError('Internal server error') }),
    );
}

// ---------------------------------------------------------------------------
// Reviews (people's review summary — history badges)
// ---------------------------------------------------------------------------

/** Mock GET /api/reviews/summary/:type — batch review summaries for history badges */
export async function mockReviewsSummary(page: Page, summaries: readonly ReviewSummaryDto[] = []): Promise<void> {
    await page.route('**/api/reviews/summary/**', route => route.fulfill({ json: apiSuccess(summaries) }));
}

/** Mock GET /api/reviews/list/:type/:versionId — votes for the review block */
export async function mockReviewsList(page: Page, reviews: readonly ReviewDto[] = []): Promise<void> {
    await page.route('**/api/reviews/list/**', route => route.fulfill({ json: apiSuccess(reviews) }));
}

/** Mock POST /api/reviews/set — the votes of the version once the vote is saved */
export async function mockReviewSet(page: Page, reviews: readonly ReviewDto[]): Promise<void> {
    await page.route('**/api/reviews/set', route => route.fulfill({ json: apiSuccess(reviews) }));
}

/** Mock GET /api/reviews/list/:type/:versionId — a server failure */
export async function mockReviewsListError(page: Page): Promise<void> {
    await page.route('**/api/reviews/list/**', route =>
        route.fulfill({ status: 500, json: apiError('Server error', 'INTERNAL_ERROR') }),
    );
}

/** Mock GET /api/reviews/summary/:type — feature flag off (404), client treats it as "no reviews" */
export async function mockReviewsSummaryFeatureOff(page: Page): Promise<void> {
    await page.route('**/api/reviews/summary/**', route =>
        route.fulfill({ status: 404, json: apiError('Feature disabled', 'FEATURE_DISABLED') }),
    );
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

/** Mock GET /api/counts — returns history counts for moderators */
export async function mockHistoryCounts(
    page: Page,
    counts: HistoryCountsDto = { pendingArticles: 0, pendingNews: 0, pendingPictures: 0 },
): Promise<void> {
    await page.route('**/api/counts', route => route.fulfill({ json: apiSuccess(counts) }));
}

/** Mock GET /api/v2/forum/unread-count — the total behind the forum badge in the sidebar; v2 has no envelope */
export async function mockForumUnreadCount(page: Page, unreadCount: number): Promise<void> {
    await page.route('**/api/v2/forum/unread-count', route => route.fulfill({ json: { unreadCount } }));
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

/** Mock GET /api/calendar/year/:year — returns the year as data */
export async function mockCalendarYear(page: Page, year: number, dto?: CalendarYearDto): Promise<void> {
    await page.route(`**/api/calendar/year/${year}`, route =>
        route.fulfill({ json: apiSuccess(dto ?? createCalendarYearDto({ year })) }),
    );
}

/** Mock GET /api/calendar/year/:year — the range check the backend applies */
export async function mockCalendarYearOutOfRange(page: Page, year: number): Promise<void> {
    await page.route(`**/api/calendar/year/${year}`, route =>
        route.fulfill({ status: 400, json: apiError('Year out of range', 'INVALID_YEAR') }),
    );
}

/** Mock GET /api/calendar/year/:year — a server failure */
export async function mockCalendarYearError(page: Page, year: number): Promise<void> {
    await page.route(`**/api/calendar/year/${year}`, route =>
        route.fulfill({ status: 500, json: apiError('Server error') }),
    );
}

// ---------------------------------------------------------------------------
// Diff (version pairs)
// ---------------------------------------------------------------------------

/** Mock GET /api/articles/versionpairs?version1=:version1 — returns version pairs */
export async function mockVersionPairs(
    page: Page,
    version1: number,
    response: VersionPairsResponseDto = mockDiffData.default,
): Promise<void> {
    await page.route('**/api/articles/versionpairs**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('version1') === String(version1)) {
            return route.fulfill({ json: apiSuccess(response) });
        }
        return route.fallback();
    });
}

/** Mock GET /api/articles/versionpairs — no previous version (404 + NO_PREVIOUS_VERSION) */
export async function mockVersionPairsNoHistory(page: Page, version1: number): Promise<void> {
    await page.route('**/api/articles/versionpairs**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('version1') === String(version1)) {
            return route.fulfill({
                status: 404,
                json: apiError('Not found', 'NO_PREVIOUS_VERSION'),
            });
        }
        return route.fallback();
    });
}

/** Mock GET /api/articles/versionpairs — generic server error */
export async function mockVersionPairsServerError(page: Page, version1: number, status = 500): Promise<void> {
    await page.route('**/api/articles/versionpairs**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('version1') === String(version1)) {
            return route.fulfill({ status, json: apiError('Internal server error') });
        }
        return route.fallback();
    });
}

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

/** Mock GET /api/news/topics — the news sections */
export async function mockNewsTopicsApi(page: Page, topics: readonly NewsTopicDto[] = mockNewsTopics): Promise<void> {
    await page.route('**/api/news/topics', route => route.fulfill({ json: apiSuccess(topics) }));
}

/**
 * Mock GET /api/news/list?articleId= or ?title= — the news about an article, or linked to a title
 * without one, each request answered for the page it asks for
 */
export async function mockArticleNewsApi(
    page: Page,
    source: NewsListSource,
    respond: (pageNumber: number) => NewsListResponseDto,
): Promise<void> {
    const [param, value] = 'articleId' in source ? ['articleId', String(source.articleId)] : ['title', source.title];
    await page.route('**/api/news/list?**', route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get(param) !== value) return route.fallback();
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        return route.fulfill({ json: apiSuccess(respond(pageNumber)) });
    });
}

/** Mock GET /api/articles/:id/counts — the badges of the article's news and discussion tabs */
export async function mockArticleCounts(page: Page, articleId: number, counts: ArticleCountsDto): Promise<void> {
    await page.route(`**/api/articles/${articleId}/counts`, route => route.fulfill({ json: apiSuccess(counts) }));
}

/** Mock GET /api/news/show/:id — one news item for its page */
export async function mockNewsShow(page: Page, id: number, data: ArticleVersionDto): Promise<void> {
    await page.route(`**/api/news/show/${id}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock GET /api/news/history — the versions of one news item, or of every one when no id is given */
export async function mockNewsHistory(
    page: Page,
    response: ArticleHistoryResponseDto,
    articleId?: number,
): Promise<void> {
    await page.route('**/api/news/history**', route => {
        const url = new URL(route.request().url());
        if (articleId === undefined || url.searchParams.get('articleId') === String(articleId)) {
            return route.fulfill({ json: apiSuccess(response) });
        }
        return route.fallback();
    });
}

/** Mock GET /api/news/version/:versionId — a news version, raw, for the editor */
export async function mockNewsVersion(page: Page, versionId: number, data: ArticleVersionDto): Promise<void> {
    await page.route(`**/api/news/version/${versionId}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock GET /api/news/version-show/:versionId — a news version, formatted, for its tab */
export async function mockNewsVersionShow(page: Page, versionId: number, data: ArticleVersionDto): Promise<void> {
    await page.route(`**/api/news/version-show/${versionId}`, route => route.fulfill({ json: apiSuccess(data) }));
}

/** Mock POST /api/news/save — the saved version */
export async function mockNewsSave(page: Page, response: SaveArticleVersionResponseDto): Promise<void> {
    await page.route('**/api/news/save', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

/** Mock POST /api/news/create — the first version of the new news item */
export async function mockNewsCreate(page: Page, response: CreateArticleResponseDto): Promise<void> {
    await page.route('**/api/news/create', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

/** Mock POST /api/news/:id/meta — what the news item holds after the change */
export async function mockNewsMeta(page: Page, id: number, response: NewsMetaResponseDto): Promise<void> {
    await page.route(`**/api/news/${id}/meta`, route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: apiSuccess(response) });
    });
}

// User profiles

/** Mock GET /api/v2/users/{login} and /api/v2/users/by-name/{name} — v2 has no envelope */
export async function mockUserProfile(page: Page, profile: UserProfileDto = createUserProfileDto()): Promise<void> {
    await page.route('**/api/v2/users/**', route => route.fulfill({ json: profile }));
}

/** Mock GET /api/v2/users/** — no such user, as an RFC 9457 problem */
export async function mockUserProfileNotFound(page: Page): Promise<void> {
    await page.route('**/api/v2/users/**', route => fulfillProblem(route, 404, 'Not Found'));
}

/**
 * The login bridge failing once on a v2 route: a 503 `login-unavailable`, then whatever the route
 * answers otherwise. Register it after the route's own mock, so it is asked first.
 */
export async function mockLoginUnavailableOnce(page: Page, urlPattern: string): Promise<void> {
    let failed = false;
    await page.route(urlPattern, route => {
        if (failed) return route.fallback();
        failed = true;
        return route.fulfill({
            status: 503,
            contentType: 'application/problem+json',
            headers: { 'Retry-After': '1' },
            body: JSON.stringify({
                type: 'https://drevo-info.ru/problems/login-unavailable',
                title: 'Login unavailable',
                status: 503,
            }),
        });
    });
}
