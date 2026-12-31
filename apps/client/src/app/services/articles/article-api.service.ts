import { environment } from '../../../environments/environment';
import { DEFAULT_ARTICLE_SEARCH_PAGE_SIZE } from './article.constants';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ApiResponse,
    ArticleCountsDto,
    ArticleFindResponseDto,
    ArticleHistoryRequestDto,
    ArticleHistoryResponseDto,
    ArticleLinkedHereResponseDto,
    ArticlePreviewRequestDto,
    ArticlePreviewResponseDto,
    ArticleSearchResponseDto,
    ArticleVersionDto,
    CreateArticleRequestDto,
    CreateArticleResponseDto,
    EditCheckResponseDto,
    ModerationRequestDto,
    ModerationResponseDto,
    PageKind,
    RenameArticleResponseDto,
    SaveArticleVersionRequestDto,
    SaveArticleVersionResponseDto,
    VersionPairsResponseDto,
    assertIsDefined,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

const NOT_FOUND_STATUS = 404;

/**
 * Low-level API service for article-related HTTP requests.
 *
 * IMPORTANT: This service should NOT be used directly by components or other services.
 * All article-related operations should go through ArticleService, which handles
 * data mapping and additional business logic.
 *
 * @internal Use ArticleService instead
 */
@Injectable({
    providedIn: 'root',
})
export class ArticleApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /**
     * Get article by ID
     *
     * @param id - Article ID
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with raw API response
     */
    getArticle(id: number, kind: PageKind = 'articles'): Observable<ArticleVersionDto> {
        return this.http
            .get<ApiResponse<ArticleVersionDto>>(`${this.apiUrl}/api/${kind}/show/${id}`, {
                withCredentials: true,
                context: this.answeredNotFoundContext(),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Get article version for viewing (with formatted HTML content)
     *
     * @param versionId - Version ID
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with raw API response containing version details
     */
    getVersionShow(versionId: number, kind: PageKind = 'articles'): Observable<ArticleVersionDto> {
        return this.http
            .get<ApiResponse<ArticleVersionDto>>(`${this.apiUrl}/api/${kind}/version-show/${versionId}`, {
                withCredentials: true,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Get article version by ID (for editing)
     *
     * @param versionId - Version ID
     * @returns Observable with raw API response containing version details
     */
    getArticleVersion(versionId: number, kind: PageKind = 'articles'): Observable<ArticleVersionDto> {
        return this.http
            .get<ApiResponse<ArticleVersionDto>>(`${this.apiUrl}/api/${kind}/version/${versionId}`, {
                withCredentials: true,
                context: this.answeredNotFoundContext(),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Search articles by title
     *
     * @param query - Search query string (empty string returns all articles)
     * @param page - Page number (1-based)
     * @param pageSize - Number of items per page
     * @returns Observable with raw API response
     */
    searchArticles(
        query = '',
        page = 1,
        pageSize = DEFAULT_ARTICLE_SEARCH_PAGE_SIZE,
    ): Observable<ArticleSearchResponseDto> {
        let params = new HttpParams().set('page', page.toString()).set('size', pageSize.toString());

        const trimmedQuery = query.trim();
        if (trimmedQuery) {
            params = params.set('q', trimmedQuery);
        }

        return this.http
            .get<ApiResponse<ArticleSearchResponseDto>>(`${this.apiUrl}/api/articles/search`, {
                params,
                withCredentials: true,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Get articles that link to the given article (by title).
     *
     * @param title - Title of the target article
     * @param query - Filter substring (empty string for no filter)
     * @param page - Page number (1-based)
     * @param pageSize - Number of items per page
     * @returns Observable with raw API response
     */
    getLinkedHere(
        title: string,
        query: string,
        page: number,
        pageSize: number,
    ): Observable<ArticleLinkedHereResponseDto> {
        const params = new HttpParams()
            .set('title', title)
            .set('q', query)
            .set('page', page.toString())
            .set('size', pageSize.toString());

        return this.http
            .get<ApiResponse<ArticleLinkedHereResponseDto>>(`${this.apiUrl}/api/articles/linkedhere`, {
                params,
                withCredentials: true,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /** Get the badges of an article's tabs. Errors are not auto-notified — a missing badge is not worth a toast. */
    getCounts(articleId: number): Observable<ArticleCountsDto> {
        return this.http
            .get<ApiResponse<ArticleCountsDto>>(`${this.apiUrl}/api/articles/${articleId}/counts`, {
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Resolve an article id by its title.
     *
     * @param title - Article title (decoded, with spaces)
     * @returns Observable with raw find response
     */
    findArticleByTitle(title: string): Observable<ArticleFindResponseDto> {
        const params = new HttpParams().set('title', title);

        return this.http
            .get<ApiResponse<ArticleFindResponseDto>>(`${this.apiUrl}/api/articles/find`, {
                params,
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Ask whether the current user may open the editor
     *
     * @param kind - Page kind
     * @param versionId - The version to edit; without it, a new page of the kind
     * @returns Observable with the verdict; a failure is the caller's to report
     */
    checkEdit(kind: PageKind, versionId?: number): Observable<EditCheckResponseDto> {
        const params = versionId === undefined ? undefined : new HttpParams().set('versionId', versionId);

        return this.http
            .get<ApiResponse<EditCheckResponseDto>>(`${this.apiUrl}/api/${kind}/edit-check`, {
                params,
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Create a new article.
     *
     * Errors are not auto-notified — the editor handles 409/400/403 itself.
     *
     * @param request - Create request with title, content, and optional info
     * @returns Observable with raw create response
     */
    createArticle(request: CreateArticleRequestDto): Observable<CreateArticleResponseDto> {
        const context = new HttpContext().set(SKIP_ERROR_NOTIFICATION, true);

        return this.http
            .post<ApiResponse<CreateArticleResponseDto>>(`${this.apiUrl}/api/articles/create`, request, {
                withCredentials: true,
                context,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Save article version
     *
     * @param request - Save request with versionId, content, and optional info
     * @returns Observable with raw API response
     */
    saveArticleVersion(
        request: SaveArticleVersionRequestDto,
        kind: PageKind = 'articles',
    ): Observable<SaveArticleVersionResponseDto> {
        const context = new HttpContext().set(SKIP_ERROR_NOTIFICATION, true);

        return this.http
            .post<ApiResponse<SaveArticleVersionResponseDto>>(`${this.apiUrl}/api/${kind}/save`, request, {
                withCredentials: true,
                context,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    getArticlesHistory(
        request: ArticleHistoryRequestDto = {},
        kind: PageKind = 'articles',
        context?: HttpContext,
    ): Observable<ArticleHistoryResponseDto> {
        const {
            page = 1,
            pageSize = DEFAULT_ARTICLE_SEARCH_PAGE_SIZE,
            approved,
            author,
            articleId,
            excludeCancelled,
        } = request;

        let params = new HttpParams().set('page', page.toString()).set('size', pageSize.toString());

        if (approved !== undefined) {
            params = params.set('approved', approved.toString());
        }

        if (author) {
            params = params.set('author', author);
        }

        if (articleId !== undefined) {
            params = params.set('articleId', articleId.toString());
        }

        if (excludeCancelled) {
            params = params.set('excludeCancelled', '1');
        }

        return this.http
            .get<ApiResponse<ArticleHistoryResponseDto>>(`${this.apiUrl}/api/${kind}/history`, {
                params,
                withCredentials: true,
                context,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Moderate article version (approve or reject)
     *
     * @param request - Moderation request with versionId, approved status, and optional comment
     * @returns Observable with moderation response
     */
    moderateVersion(request: ModerationRequestDto, kind: PageKind = 'articles'): Observable<ModerationResponseDto> {
        return this.http
            .post<ApiResponse<ModerationResponseDto>>(`${this.apiUrl}/api/${kind}/moderate`, request, {
                withCredentials: true,
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Preview formatted article content without saving
     *
     * @param request - Preview request with content and articleId
     * @returns Observable with formatted HTML content
     */
    previewArticle(
        request: ArticlePreviewRequestDto,
        kind: PageKind = 'articles',
    ): Observable<ArticlePreviewResponseDto> {
        return this.http
            .post<ApiResponse<ArticlePreviewResponseDto>>(`${this.apiUrl}/api/${kind}/preview`, request, {
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Update article topics
     *
     * @param articleId - Article ID
     * @param topics - Array of topic IDs
     * @returns Observable with updated topic IDs
     */
    updateTopics(articleId: number, topics: readonly number[]): Observable<readonly number[]> {
        return this.http
            .post<ApiResponse<{ readonly topics: readonly number[] }>>(
                `${this.apiUrl}/api/articles/${articleId}/topics`,
                { topics },
                { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true) },
            )
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data.topics;
                }),
            );
    }

    renameArticle(articleId: number, title: string): Observable<RenameArticleResponseDto> {
        return this.http
            .post<ApiResponse<RenameArticleResponseDto>>(
                `${this.apiUrl}/api/articles/${articleId}/rename`,
                { title },
                { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true) },
            )
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Get two versions for diff comparison
     *
     * @param version1 - Primary version ID
     * @param version2 - Optional secondary version ID (auto-detected if omitted)
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with version pairs DTO
     */
    getVersionPairs(
        version1: number,
        version2?: number,
        kind: PageKind = 'articles',
    ): Observable<VersionPairsResponseDto> {
        let params = new HttpParams().set('version1', version1.toString());

        if (version2 !== undefined) {
            params = params.set('version2', version2.toString());
        }

        return this.http
            .get<ApiResponse<VersionPairsResponseDto>>(`${this.apiUrl}/api/${kind}/versionpairs`, {
                params,
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /** For a read whose every caller shows its own state on a 404, which a toast would only repeat. */
    private answeredNotFoundContext(): HttpContext {
        return new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [NOT_FOUND_STATUS]);
    }
}
