import {
    apiError,
    apiSuccess,
    createCalendarYearDto,
    createInworkItemDto,
    createPictureRequestDto,
    createPicturesListResponse,
    createUserProfileDto,
    mockPictureData,
    mockUsers,
} from '../mocks';
import {
    createArticleHistoryItemDto,
    createArticleHistoryResponse,
    createArticlesSearchResponse,
    createModerationResponseDto,
    createCreateArticleResponseDto,
    createSaveArticleVersionResponseDto,
    mockArticleData,
    mockArticleViewData,
    mockDiffData,
} from '../mocks/articles';
import { createForumTopicListResponse, mockForumSections } from '../mocks/forum';
import { createLinkedHereResponse } from '../mocks/linked-here';
import { mockNewsSections } from '../mocks/news';
import { createRemarkDto } from '../mocks/remarks';
import {
    ArticleCountsDto,
    ArticleHistoryResponseDto,
    ArticleLinkedHereResponseDto,
    ArticleSearchResponseDto,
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
    NewRemark,
    NewsListResponseDto,
    NewsListSource,
    NewsMetaResponseDto,
    OpenedPageDto,
    OpenedVersionDto,
    PictureDto,
    PictureRequestDto,
    PictureRequestListResponseDto,
    PicturesListResponseDto,
    PictureUsageDto,
    RemarkListDto,
    ReviewDto,
    ReviewSummaryDto,
    SaveArticleVersionResponseDto,
    User,
    UserProfileDto,
    VersionComparisonDto,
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
    await mockNewestVersions(page);
}

/**
 * Mock GET /api/{kind}/edit-check — what every editor route asks before it opens.
 * A later call overrides the default a signed-in page starts with.
 */
export async function mockEditCheck(page: Page, verdict: EditCheckResponseDto = { allowed: true }): Promise<void> {
    await page.route('**/api/*/edit-check**', route => route.fulfill({ json: apiSuccess(verdict) }));
}

/** Matches GET /api/v2/article-versions (with or without query params), but NOT /api/v2/article-versions/:id */
const ARTICLE_VERSIONS_LIST_RE = /\/api\/v2\/article-versions(\?.*)?$/;
const NEWS_VERSIONS_LIST_RE = /\/api\/v2\/news-versions(\?.*)?$/;

/**
 * Mock GET /api/v2/{article,news}-versions for the newest version of a page in one status — how the
 * editor learns that the version it edits is outdated. A later call overrides the default
 * a signed-in page starts with: no version newer than the edited one.
 */
export async function mockNewestVersions(
    page: Page,
    newest: { readonly approved?: number; readonly pending?: number } = {},
): Promise<void> {
    await page.route(/\/api\/v2\/(article|news)-versions\?/, route => {
        const params = new URL(route.request().url()).searchParams;
        if (params.get('size') !== '1' || !params.has('pageId')) {
            return route.fallback();
        }
        const versionId = params.get('moderation') === 'approved' ? newest.approved : newest.pending;
        const items = versionId === undefined ? [] : [createArticleHistoryItemDto({ versionId })];
        return route.fulfill({ json: createArticleHistoryResponse(items) });
    });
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

/** Hold back the check of the session until `release`; register after the mock that answers it then */
export function holdSessionCheck(page: Page): Promise<HeldRequests> {
    return holdRequests(page, /\/api\/auth\/me$/);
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

/** Matches GET /api/v2/pictures (with or without query params), but NOT /api/v2/pictures/:id */
const PICTURES_LIST_RE = /\/api\/v2\/pictures(\?.*)?$/;

/** Mock GET /api/v2/pictures — paginated list; the pictures the editor asks for by `ids` come from here too */
export async function mockPicturesApi(
    page: Page,
    response: PicturesListResponseDto = createPicturesListResponse(mockPictureData.fullPage),
): Promise<void> {
    await page.route(PICTURES_LIST_RE, route => route.fulfill({ json: response }));
}

/** Mock GET /api/v2/pictures — empty list */
export async function mockPicturesEmpty(page: Page): Promise<void> {
    await mockPicturesApi(page, createPicturesListResponse([]));
}

/** Mock GET /api/v2/pictures — server error */
export async function mockPicturesError(page: Page, status = 500): Promise<void> {
    await page.route(PICTURES_LIST_RE, route => fulfillProblem(route, status, 'Internal Server Error'));
}

/** Matches GET /api/v2/pictures/:id for one id */
function pictureRe(id: number): RegExp {
    return new RegExp(`/api/v2/pictures/${id}$`);
}

/** Mock GET /api/v2/pictures/:id — single picture detail; the writes of the same URL have mocks of their own */
export async function mockPictureDetail(page: Page, id: number, picture: PictureDto): Promise<void> {
    await page.route(pictureRe(id), route =>
        route.request().method() === 'GET' ? route.fulfill({ json: picture }) : route.fallback(),
    );
}

/** Mock GET /api/v2/pictures/:id — 404 */
export async function mockPictureNotFound(page: Page, id: number): Promise<void> {
    await page.route(pictureRe(id), route => fulfillProblem(route, 404, 'Not Found'));
}

/** Mock GET /api/v2/pictures/:id — server error */
export async function mockPictureDetailError(page: Page, id: number, status = 500): Promise<void> {
    await page.route(pictureRe(id), route => fulfillProblem(route, status, 'Internal Server Error'));
}

/** Matches GET /api/v2/pictures/:id/usage for one id */
function pictureUsageRe(id: number): RegExp {
    return new RegExp(`/api/v2/pictures/${id}/usage$`);
}

/** Mock GET /api/v2/pictures/:id/usage — the articles and the news that show the picture */
export async function mockPictureUsage(page: Page, pictureId: number, usage: PictureUsageDto): Promise<void> {
    await page.route(pictureUsageRe(pictureId), route => route.fulfill({ json: usage }));
}

/** Mock GET /api/v2/pictures/:id/usage — server error */
export async function mockPictureUsageError(page: Page, pictureId: number): Promise<void> {
    await page.route(pictureUsageRe(pictureId), route => fulfillProblem(route, 500, 'Internal Server Error'));
}

/** Matches GET /api/v2/picture-requests, about every picture and about one alike */
const PICTURE_REQUESTS_RE = /\/api\/v2\/picture-requests(\?.*)?$/;

function createPictureRequestsResponse(items: readonly PictureRequestDto[]): PictureRequestListResponseDto {
    return { items, total: items.length, page: 1, pageSize: 100, totalPages: 1 };
}

/** The picture a request for picture requests names; undefined when it asks about every one. */
function askedPictureId(route: Route): number | undefined {
    const id = new URL(route.request().url()).searchParams.get('pictureId');
    return id === null ? undefined : Number(id);
}

/** Mock GET /api/v2/picture-requests?pictureId= — what waits for a moderator about one picture */
export async function mockPicturePending(
    page: Page,
    pictureId: number,
    pending: readonly PictureRequestDto[] = [],
): Promise<void> {
    await page.route(PICTURE_REQUESTS_RE, route =>
        askedPictureId(route) === pictureId
            ? route.fulfill({ json: createPictureRequestsResponse(pending) })
            : route.fallback(),
    );
}

/** Mock GET /api/v2/picture-requests — what waits for a moderator about every picture */
export async function mockPicturesPendingList(page: Page, items: readonly PictureRequestDto[] = []): Promise<void> {
    await page.route(PICTURE_REQUESTS_RE, route =>
        askedPictureId(route) === undefined
            ? route.fulfill({ json: createPictureRequestsResponse(items) })
            : route.fallback(),
    );
}

/** Mock GET /api/v2/picture-requests — empty list */
export async function mockPicturesPendingEmpty(page: Page): Promise<void> {
    await mockPicturesPendingList(page, []);
}

/** Mock GET /api/v2/picture-requests — server error */
export async function mockPicturesPendingError(page: Page, status = 500): Promise<void> {
    await page.route(PICTURE_REQUESTS_RE, route =>
        askedPictureId(route) === undefined ? fulfillProblem(route, status, 'Internal Server Error') : route.fallback(),
    );
}

/** Why the API refuses a picture write: the status, and the problem it answers with. */
export interface PictureRefusal {
    readonly refused: number;
    /** The last part of the problem's type; a problem without one is `about:blank`. */
    readonly type?: 'account-restricted' | 'picture-in-use' | 'picture-not-editable' | 'picture-refused';
    /** What the problem carries beside the title: `errors`, or `articles` and `news`. */
    readonly details?: object;
}

/** Matches every URL that takes a picture write: the pictures, one of them and one request about them. */
const PICTURE_WRITE_RE = /\/api\/v2\/(pictures$|(pictures|picture-requests)\/\d+)/;

/**
 * Answer every picture write with a 500. Register it before the mocks of the writes a test expects: any other
 * one fails here, where the dev server's proxy would hand it to a live backend.
 */
export async function refusePictureWrites(page: Page): Promise<void> {
    await page.route(PICTURE_WRITE_RE, route =>
        route.request().method() === 'GET' ? route.fallback() : fulfillProblem(route, 500, 'Not mocked'),
    );
}

/** Mock one write under /api/v2/; the other methods of its URL go on to the mocks before it. */
async function mockPictureWrite(
    page: Page,
    [method, path, status]: readonly ['PATCH' | 'POST' | 'DELETE', string, number],
    reply?: PictureDto | PictureRequestDto | PictureRefusal,
): Promise<void> {
    await page.route(new RegExp(`/api/v2/${path}$`), route => {
        if (route.request().method() !== method) return route.fallback();
        if (!reply || !('refused' in reply)) return route.fulfill({ status, json: reply });
        const { refused, type, details } = reply;
        return fulfillProblem(route, refused, 'Refused', {
            ...(type ? { type: `https://drevo-info.ru/problems/${type}` } : {}),
            ...details,
        });
    });
}

/** Mock POST /api/v2/pictures — a new picture */
export async function mockPictureUpload(page: Page, reply: PictureDto | PictureRefusal): Promise<void> {
    await mockPictureWrite(page, ['POST', 'pictures', 201], reply);
}

/** Mock PATCH /api/v2/pictures/:id — the texts changed at once */
export async function mockPictureUpdate(page: Page, id: number, reply: PictureDto | PictureRefusal): Promise<void> {
    await mockPictureWrite(page, ['PATCH', `pictures/${id}`, 200], reply);
}

/** Mock POST /api/v2/pictures/:id/file — the file replaced at once */
export async function mockPictureReplaceFile(
    page: Page,
    id: number,
    reply: PictureDto | PictureRefusal,
): Promise<void> {
    await mockPictureWrite(page, ['POST', `pictures/${id}/file`, 200], reply);
}

/** Mock DELETE /api/v2/pictures/:id */
export async function mockPictureDelete(page: Page, id: number, refusal?: PictureRefusal): Promise<void> {
    await mockPictureWrite(page, ['DELETE', `pictures/${id}`, 204], refusal);
}

/** Mock POST /api/v2/pictures/:id/requests — whatever a member asks a moderator for */
export async function mockPictureChangeRequest(
    page: Page,
    id: number,
    reply: PictureRequestDto | PictureRefusal = createPictureRequestDto(),
): Promise<void> {
    await mockPictureWrite(page, ['POST', `pictures/${id}/requests`, 201], reply);
}

/** Mock POST /api/v2/picture-requests/:id/approval */
export async function mockPictureApprovePending(page: Page, id: number, refusal?: PictureRefusal): Promise<void> {
    await mockPictureWrite(page, ['POST', `picture-requests/${id}/approval`, 204], refusal);
}

/** Mock DELETE /api/v2/picture-requests/:id — turned down by a moderator, or taken back by its member */
export async function mockPictureWithdrawPending(page: Page, id: number, refusal?: PictureRefusal): Promise<void> {
    await mockPictureWrite(page, ['DELETE', `picture-requests/${id}`, 204], refusal);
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

interface HeldRequests {
    readonly heldCount: () => number;
    readonly release: () => Promise<void>;
}

/** Hold back the images matching the pattern until `release`; needs `mockPictureImages` to answer them then */
export function holdPictureImages(page: Page, url: RegExp): Promise<HeldRequests> {
    return holdRequests(page, url);
}

/** Hold back the requests matching the pattern until `release`, then leave them to the mocks registered before */
async function holdRequests(page: Page, url: RegExp): Promise<HeldRequests> {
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

/** Matches GET /api/v2/articles (with or without query params), but NOT /api/v2/articles/:id */
export const ARTICLES_LIST_RE = /\/api\/v2\/articles(\?.*)?$/;

/** Mock GET /api/v2/articles — returns paginated articles list */
export async function mockArticlesApi(
    page: Page,
    response: ArticleSearchResponseDto = createArticlesSearchResponse(mockArticleData.smallList),
): Promise<void> {
    await page.route(ARTICLES_LIST_RE, route => route.fulfill({ json: response }));
}

/** Mock GET /api/v2/articles — empty list */
export async function mockArticlesEmpty(page: Page): Promise<void> {
    await mockArticlesApi(page, createArticlesSearchResponse([]));
}

/** Mock GET /api/v2/articles/:id — single article for the article page */
export async function mockArticleShow(
    page: Page,
    id: number,
    data: OpenedPageDto = mockArticleViewData.single,
): Promise<void> {
    await page.route(`**/api/v2/articles/${id}`, route => route.fulfill({ json: data }));
}

/** Hold back an article until `release`; register after the mock that answers it then */
export function holdArticleShow(page: Page, id: number): Promise<HeldRequests> {
    return holdRequests(page, new RegExp(`/api/v2/articles/${id}$`));
}

/** Mock GET /api/v2/articles/:id — 404 not found */
export async function mockArticleShowNotFound(page: Page, id: number): Promise<void> {
    await page.route(`**/api/v2/articles/${id}`, route => fulfillProblem(route, 404, 'Not Found'));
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

/** Mock GET /api/v2/articles/:id — server error */
export async function mockArticleShowError(page: Page, id: number, status = 500): Promise<void> {
    await page.route(`**/api/v2/articles/${id}`, route => fulfillProblem(route, status, 'Internal Server Error'));
}

/** Mock GET /api/v2/article-versions for a specific article */
export async function mockArticleHistory(
    page: Page,
    articleId: number,
    response: ArticleHistoryResponseDto = createArticleHistoryResponse(mockArticleViewData.historyItems),
): Promise<void> {
    await page.route(ARTICLE_VERSIONS_LIST_RE, route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('pageId') === String(articleId)) {
            return route.fulfill({ json: response });
        }
        return route.fallback();
    });
}

/** Mock GET /api/v2/article-versions for a specific article — server error */
export async function mockArticleHistoryError(page: Page, articleId: number, status = 500): Promise<void> {
    await page.route(ARTICLE_VERSIONS_LIST_RE, route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('pageId') === String(articleId)) {
            return fulfillProblem(route, status, 'Internal Server Error');
        }
        return route.fallback();
    });
}

/**
 * Mock GET /api/v2/article-backlinks — paginated linked-here list.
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
    await page.route('**/api/v2/article-backlinks**', route => {
        const url = new URL(route.request().url());
        const query = url.searchParams.get('q') ?? '';
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        return route.fulfill({ json: typeof response === 'function' ? response(query, pageNumber) : response });
    });
}

function isLinkedHerePage(url: string, query: string, pageNumber: number): boolean {
    const { pathname, searchParams } = new URL(url);
    return (
        pathname.endsWith('/api/v2/article-backlinks') &&
        (searchParams.get('q') ?? '') === query &&
        Number(searchParams.get('page') ?? '1') === pageNumber
    );
}

/** Leave one «linked here» page unanswered, so it stays loading for the rest of the test; register after `mockLinkedHereApi` */
export async function holdLinkedHerePage(page: Page, query: string, pageNumber: number): Promise<void> {
    await page.route('**/api/v2/article-backlinks**', route =>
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

/** Mock GET /api/v2/article-versions/:versionId — a version for its page and for the editor */
export async function mockArticleVersion(page: Page, versionId: number, data: OpenedVersionDto): Promise<void> {
    await page.route(`**/api/v2/article-versions/${versionId}`, route => route.fulfill({ json: data }));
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

/** Hold POST /api/articles/save until the returned function refuses it with a status */
export async function holdArticleSave(page: Page): Promise<(status: number) => void> {
    let refuse: (status: number) => void = () => undefined;
    const refusal = new Promise<number>(resolve => (refuse = resolve));
    await page.route('**/api/articles/save', async route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ status: await refusal, json: apiError('Internal server error') });
    });
    return refuse;
}

/** Mock POST /api/v2/wiki/preview — success, returns formatted HTML */
export async function mockArticlePreview(page: Page, html = '<p>Отформатированный текст</p>'): Promise<void> {
    await page.route('**/api/v2/wiki/preview', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return route.fulfill({ json: { html } });
    });
}

/** Mock POST /api/v2/wiki/preview — error */
export async function mockArticlePreviewError(page: Page, status = 500): Promise<void> {
    await page.route('**/api/v2/wiki/preview', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        return fulfillProblem(route, status, 'Internal Server Error');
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

/** Mock GET /api/v2/article-versions — returns all items (no pageId filter) */
export async function mockGlobalHistory(
    page: Page,
    response: ArticleHistoryResponseDto = createArticleHistoryResponse([...mockArticleViewData.historyItems]),
): Promise<void> {
    await mockInworkList(page, []);
    await page.route(ARTICLE_VERSIONS_LIST_RE, route => route.fulfill({ json: response }));
}

/** Mock GET /api/v2/article-versions — answers each request with the page it asks for */
export async function mockGlobalHistoryPaged(
    page: Page,
    respond: (requestedPage: number) => ArticleHistoryResponseDto,
): Promise<void> {
    await mockInworkList(page, []);
    await page.route(ARTICLE_VERSIONS_LIST_RE, route => {
        const requestedPage = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
        return route.fulfill({ json: respond(requestedPage) });
    });
}

/** Mock GET /api/v2/article-versions — server error */
export async function mockGlobalHistoryError(page: Page, status = 500): Promise<void> {
    await mockInworkList(page, []);
    await page.route(ARTICLE_VERSIONS_LIST_RE, route => fulfillProblem(route, status, 'Internal Server Error'));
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
// Remarks on an edit
// ---------------------------------------------------------------------------

const REMARKS_RE = /\/api\/v2\/(?:article|news)-versions\/(\d+)\/remarks$/;
const REMARK_RE = /\/api\/v2\/edit-remarks\/(\d+)$/;

/** Turn the remarks on in this browser, as a reader has to do for themselves */
export async function turnRemarksOn(page: Page): Promise<void> {
    await page.addInitScript(() => localStorage.setItem('drevo-remarks', 'on'));
}

/** What `mockRemarks` was asked for so far */
export interface RemarkRequests {
    /** The ids of the versions whose list was read, in order */
    readonly read: number[];
    readonly written: (NewRemark & { readonly versionId: number })[];
}

/**
 * Mock the remarks of one edit: every version answers the same list, a POST adds to it as the signed-in
 * reader and a DELETE takes from it. A remark whose text is a key of `refusals` is refused with its value.
 */
export async function mockRemarks(
    page: Page,
    initial: RemarkListDto,
    refusals: Readonly<Record<string, string>> = {},
): Promise<RemarkRequests> {
    let list = initial;
    let lastId = Math.max(0, ...initial.remarks.map(remark => remark.id));
    const requests: RemarkRequests = { read: [], written: [] };

    await page.route(REMARKS_RE, route => {
        const versionId = Number(REMARKS_RE.exec(route.request().url())?.[1]);
        if (route.request().method() === 'GET') {
            requests.read.push(versionId);
            return route.fulfill({ json: list });
        }
        const remark = route.request().postDataJSON() as NewRemark;
        requests.written.push({ ...remark, versionId });
        const refusal = refusals[remark.text];
        if (refusal) {
            return fulfillProblem(route, 422, 'Unprocessable Content', {
                type: 'https://drevo-info.ru/problems/edit-remark-refused',
                errors: { text: [refusal] },
            });
        }
        lastId += 1;
        const { text, quote } = remark;
        const added = createRemarkDto(
            {
                text,
                quote: quote ? { text: quote.text, place: quote.place ?? null } : null,
                versionId,
                allowed: ['delete'],
            },
            lastId,
        );
        list = { ...list, remarks: [...list.remarks, added] };
        return route.fulfill({ status: 201, json: list });
    });
    await page.route(REMARK_RE, route => {
        const id = Number(REMARK_RE.exec(route.request().url())?.[1]);
        list = { ...list, remarks: list.remarks.filter(remark => remark.id !== id) };
        return route.fulfill({ json: list });
    });

    return requests;
}

/** Mock the remarks of every version: a server failure */
export async function mockRemarksError(page: Page): Promise<void> {
    await page.route(REMARKS_RE, route => fulfillProblem(route, 500, 'Internal Server Error'));
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

/** Mock GET /api/v2/moderation-counts — what waits for a moderator */
export async function mockHistoryCounts(
    page: Page,
    counts: HistoryCountsDto = { articles: 0, news: 0, pictures: 0 },
): Promise<void> {
    await page.route('**/api/v2/moderation-counts', route => route.fulfill({ json: counts }));
}

/** Mock GET /api/v2/forum/unread-count — the total behind the forum badge in the sidebar; v2 has no envelope */
export async function mockForumUnreadCount(page: Page, unreadCount: number): Promise<void> {
    await page.route('**/api/v2/forum/unread-count', route => route.fulfill({ json: { unreadCount } }));
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

/** Mock GET /api/v2/calendar/:year — returns the year as data */
export async function mockCalendarYear(page: Page, year: number, dto?: CalendarYearDto): Promise<void> {
    await page.route(`**/api/v2/calendar/${year}`, route =>
        route.fulfill({ json: dto ?? createCalendarYearDto({ year }) }),
    );
}

/** Mock GET /api/v2/calendar/:year — the range check the backend applies */
export async function mockCalendarYearOutOfRange(page: Page, year: number): Promise<void> {
    await page.route(`**/api/v2/calendar/${year}`, route => fulfillProblem(route, 404, 'Not Found'));
}

/** Mock GET /api/v2/calendar/:year — a server failure */
export async function mockCalendarYearError(page: Page, year: number): Promise<void> {
    await page.route(`**/api/v2/calendar/${year}`, route => fulfillProblem(route, 500, 'Internal Server Error'));
}

// ---------------------------------------------------------------------------
// Diff (version pairs)
// ---------------------------------------------------------------------------

/** Matches GET /api/v2/{article|news}-versions/:id/comparison, whatever the version is compared with */
function comparisonRe(versionId: number): RegExp {
    return new RegExp(`/api/v2/(?:article|news)-versions/${versionId}/comparison(\\?.*)?$`);
}

/** Mock GET /api/v2/article-versions/:id/comparison — a version beside the one it is compared with */
export async function mockVersionPairs(
    page: Page,
    versionId: number,
    response: VersionComparisonDto = mockDiffData.default,
): Promise<void> {
    await page.route(comparisonRe(versionId), route => route.fulfill({ json: response }));
}

/** Mock GET /api/v2/article-versions/:id/comparison — a version with nothing before it */
export async function mockVersionPairsNoHistory(page: Page, versionId: number): Promise<void> {
    await mockVersionPairs(page, versionId, { ...mockDiffData.default, base: null });
}

/** Hold back the comparison of a version until `release`; register after the mock that answers it then */
export function holdVersionPairs(page: Page, versionId: number): Promise<HeldRequests> {
    return holdRequests(page, comparisonRe(versionId));
}

/** Mock GET /api/v2/article-versions/:id/comparison — generic server error */
export async function mockVersionPairsServerError(page: Page, versionId: number, status = 500): Promise<void> {
    await page.route(comparisonRe(versionId), route => fulfillProblem(route, status, 'Internal Server Error'));
}

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

/** Mock GET /api/v2/news-sections — the news sections */
export async function mockNewsSectionsApi(page: Page): Promise<void> {
    await page.route('**/api/v2/news-sections', route => route.fulfill({ json: { items: mockNewsSections } }));
}

/**
 * Mock GET /api/v2/news?articleId= or ?linksTo= — the news about an article, or linked to a title
 * without one, each request answered for the page it asks for
 */
export async function mockArticleNewsApi(
    page: Page,
    source: NewsListSource,
    respond: (pageNumber: number) => NewsListResponseDto,
): Promise<void> {
    const [param, value] = 'articleId' in source ? ['articleId', String(source.articleId)] : ['linksTo', source.title];
    await page.route(/\/api\/v2\/news\?/, route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get(param) !== value) return route.fallback();
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        return route.fulfill({ json: respond(pageNumber) });
    });
}

/** Mock GET /api/v2/articles/:id/counts — the badges of the article's news and discussion tabs */
export async function mockArticleCounts(page: Page, articleId: number, counts: ArticleCountsDto): Promise<void> {
    await page.route(`**/api/v2/articles/${articleId}/counts`, route => route.fulfill({ json: counts }));
}

/** Mock GET /api/v2/news/:id — one news item for its page */
export async function mockNewsShow(page: Page, id: number, data: OpenedPageDto): Promise<void> {
    await page.route(`**/api/v2/news/${id}`, route => route.fulfill({ json: data }));
}

/** Mock GET /api/v2/news-versions — the versions of one news item, or of every one when no id is given */
export async function mockNewsHistory(
    page: Page,
    response: ArticleHistoryResponseDto,
    articleId?: number,
): Promise<void> {
    await page.route(NEWS_VERSIONS_LIST_RE, route => {
        const url = new URL(route.request().url());
        if (articleId === undefined || url.searchParams.get('pageId') === String(articleId)) {
            return route.fulfill({ json: response });
        }
        return route.fallback();
    });
}

/** Mock GET /api/v2/news-versions/:versionId — a news version for its page and for the editor */
export async function mockNewsVersion(page: Page, versionId: number, data: OpenedVersionDto): Promise<void> {
    await page.route(`**/api/v2/news-versions/${versionId}`, route => route.fulfill({ json: data }));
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
