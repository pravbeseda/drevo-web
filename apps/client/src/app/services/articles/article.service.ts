import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { ArticleApiService } from './article-api.service';
import { DEFAULT_ARTICLE_SEARCH_PAGE_SIZE } from './article.constants';
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { LoggerService, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ApprovalStatus,
    ArticleCounts,
    ArticleFindResponseDto,
    ArticleFindResult,
    ArticleHistoryItem,
    ArticleHistoryItemDto,
    ArticleHistoryParams,
    ArticleHistoryResponse,
    ArticleHistoryResponseDto,
    ArticleLinkedHereParams,
    ArticleLinkedHereResponse,
    ArticleLinkedHereResponseDto,
    ArticleSearchParams,
    ArticleSearchResponse,
    ArticleSearchResult,
    ArticleSearchResponseDto,
    ArticleSearchResultDto,
    ArticleVersion,
    ArticleVersionDto,
    CreateArticleRequest,
    EditCheck,
    ModerationResult,
    PageKind,
    REVIEW_TARGET,
    RenameArticleResponse,
    SaveArticleVersionRequest,
    SaveArticleVersionResponseDto,
    SaveArticleVersionResult,
    VersionForDiff,
    VersionForDiffDto,
    VersionPairs,
    assertIsDefined,
    parseCalendarDate,
    parseDate,
} from '@drevo-web/shared';
import { Observable, Subject, forkJoin } from 'rxjs';
import { map, tap } from 'rxjs/operators';

const EDIT_REFUSED_REASON = 'Редактирование недоступно';

/**
 * Main service for article-related operations.
 *
 * This service is the single point of access for all article operations.
 * It uses ArticleApiService internally for HTTP requests and handles
 * data mapping from API models to frontend models.
 */
@Injectable({
    providedIn: 'root',
})
export class ArticleService {
    private readonly articleApiService = inject(ArticleApiService);
    private readonly countsInvalidationService = inject(CountsInvalidationService);
    private readonly logger = inject(LoggerService).withContext('ArticleService');

    private readonly _renamedSubject = new Subject<RenameArticleResponse>();
    readonly renamed$ = this._renamedSubject.asObservable();

    /**
     * Get article by ID.
     *
     * @param id - Article ID
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with mapped article
     */
    getArticle(id: number, kind: PageKind = 'articles'): Observable<ArticleVersion> {
        return this.articleApiService.getArticle(id, kind).pipe(map(response => this.mapArticleVersion(response)));
    }

    /**
     * Get article version for viewing
     *
     * @param versionId - Version ID
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with mapped article version
     */
    getVersionShow(versionId: number, kind: PageKind = 'articles'): Observable<ArticleVersion> {
        return this.articleApiService
            .getVersionShow(versionId, kind)
            .pipe(map(response => this.mapArticleVersion(response)));
    }

    /**
     * Get article version by ID (for editing)
     *
     * @param versionId - Version ID
     * @returns Observable with mapped article version (raw content)
     */
    getArticleVersion(versionId: number, kind: PageKind = 'articles'): Observable<ArticleVersion> {
        return this.articleApiService
            .getArticleVersion(versionId, kind)
            .pipe(map(response => this.mapArticleVersion(response)));
    }

    /**
     * Search articles by title
     *
     * @param params - Search parameters (query is optional - empty returns all articles)
     * @returns Observable with mapped search response
     */
    searchArticles(params: ArticleSearchParams = {}): Observable<ArticleSearchResponse> {
        const { query = '', page = 1, pageSize = DEFAULT_ARTICLE_SEARCH_PAGE_SIZE } = params;

        return this.articleApiService
            .searchArticles(query, page, pageSize)
            .pipe(map(response => this.mapSearchResponse(response)));
    }

    /**
     * Get articles that link to the given article (by title).
     *
     * @param params - Linked-here parameters (title required; query/page/pageSize optional)
     * @returns Observable with mapped linked-here response
     */
    getLinkedHere(params: ArticleLinkedHereParams): Observable<ArticleLinkedHereResponse> {
        const { title, query = '', page = 1, pageSize = DEFAULT_ARTICLE_SEARCH_PAGE_SIZE } = params;

        return this.articleApiService
            .getLinkedHere(title, query, page, pageSize)
            .pipe(map(response => this.mapLinkedHereResponse(response)));
    }

    getCounts(articleId: number): Observable<ArticleCounts> {
        return this.articleApiService
            .getCounts(articleId)
            .pipe(map(response => ({ news: response.news, forum: response.topics })));
    }

    /**
     * Resolve an article by its title.
     *
     * @param title - Article title (decoded, with spaces)
     * @returns Observable with the find result (id, or create permission)
     */
    findArticleByTitle(title: string): Observable<ArticleFindResult> {
        return this.articleApiService.findArticleByTitle(title).pipe(map(response => this.mapFindResponse(response)));
    }

    /**
     * Ask whether the current user may open the editor
     *
     * @param kind - Page kind
     * @param versionId - The version to edit; without it, a new page of the kind
     * @returns Observable with the verdict, a refusal carrying the reason to show
     */
    checkEdit(kind: PageKind, versionId?: number): Observable<EditCheck> {
        return this.articleApiService
            .checkEdit(kind, versionId)
            .pipe(
                map((response): EditCheck =>
                    response.allowed
                        ? { allowed: true }
                        : { allowed: false, reason: response.reason ?? EDIT_REFUSED_REASON },
                ),
            );
    }

    /**
     * Create a new article
     *
     * @param request - Create request with title, content, and optional info
     * @returns Observable with mapped save result
     */
    createArticle(request: CreateArticleRequest): Observable<SaveArticleVersionResult> {
        return this.articleApiService.createArticle(request).pipe(map(response => this.mapSaveResponse(response)));
    }

    /**
     * Save article version
     *
     * @param request - Save request with versionId, content, and optional info
     * @returns Observable with mapped save result
     */
    saveArticleVersion(
        request: SaveArticleVersionRequest,
        kind: PageKind = 'articles',
    ): Observable<SaveArticleVersionResult> {
        return this.articleApiService
            .saveArticleVersion(request, kind)
            .pipe(map(response => this.mapSaveResponse(response)));
    }

    /**
     * Moderate article version (approve or reject)
     *
     * @param versionId - Version ID to moderate
     * @param approved - Approval status
     * @param comment - Optional moderation comment
     * @returns Observable with moderation result
     */
    moderateVersion(
        versionId: number,
        approved: ApprovalStatus,
        comment = '',
        kind: PageKind = 'articles',
    ): Observable<ModerationResult> {
        return this.articleApiService.moderateVersion({ versionId, approved, comment }, kind).pipe(
            tap(() => this.countsInvalidationService.invalidate()),
            map(dto => ({
                versionId: dto.versionId,
                articleId: dto.articleId,
                approved: dto.approved,
                comment: dto.comment ?? '',
            })),
        );
    }

    /**
     * Preview formatted article content without saving
     *
     * @param content - Raw wiki content to format
     * @param articleId - ID of the page, 0 for one that does not exist yet
     * @returns Observable with formatted HTML string
     */
    previewArticle(content: string, articleId: number, kind: PageKind = 'articles'): Observable<string> {
        return this.articleApiService
            .previewArticle({
                kind: REVIEW_TARGET[kind],
                markup: content,
                ...(kind === 'news' && articleId > 0 ? { newsId: articleId } : {}),
            })
            .pipe(map(response => response.html));
    }

    getArticlesHistory(
        params: ArticleHistoryParams = {},
        kind: PageKind = 'articles',
    ): Observable<ArticleHistoryResponse> {
        return this.articleApiService
            .getArticlesHistory(params, kind)
            .pipe(map(response => this.mapHistoryResponse(response)));
    }

    /**
     * Whether the page has a newer version that an edit of this one would override:
     * an approved one, or one still waiting for a moderator.
     *
     * The history filters by one status at a time, hence a request for each.
     *
     * @param versionId - The version in question
     * @param articleId - The page it belongs to
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with the answer; a failure is the caller's to handle, no toast is shown
     */
    hasNewerVersion(versionId: number, articleId: number, kind: PageKind = 'articles'): Observable<boolean> {
        const context = new HttpContext().set(SKIP_ERROR_NOTIFICATION, true);
        const newestOf = (approved: ApprovalStatus): Observable<ArticleHistoryResponseDto> =>
            this.articleApiService.getArticlesHistory({ articleId, approved, pageSize: 1 }, kind, context);

        return forkJoin([newestOf(ApprovalStatus.Approved), newestOf(ApprovalStatus.Pending)]).pipe(
            map(responses => responses.some(({ items }) => items.some(item => item.versionId > versionId))),
        );
    }

    renameArticle(articleId: number, title: string): Observable<RenameArticleResponse> {
        return this.articleApiService.renameArticle(articleId, title).pipe(
            map(dto => {
                this.logger.info('Article renamed', {
                    articleId: dto.articleId,
                    oldTitle: dto.oldTitle,
                    newTitle: dto.title,
                });
                return { articleId: dto.articleId, title: dto.title };
            }),
            tap(result => this._renamedSubject.next(result)),
        );
    }

    updateTopics(articleId: number, topics: readonly number[]): Observable<readonly number[]> {
        return this.articleApiService.updateTopics(articleId, topics);
    }

    private mapArticleVersion(response: ArticleVersionDto): ArticleVersion {
        return {
            articleId: response.articleId,
            versionId: response.versionId,
            title: response.title,
            content: response.content,
            author: response.author,
            date: parseDate(response.date),
            redirect: response.redirect === 1,
            new: response.new,
            approved: response.approved,
            info: response.info,
            comment: response.comment,
            topics: response.topics ?? [],
            ...(response.newsDate ? { newsDate: parseCalendarDate(response.newsDate) } : {}),
        };
    }

    private mapSearchResponse(response: ArticleSearchResponseDto): ArticleSearchResponse {
        return {
            items: response.items.map(item => this.mapSearchResult(item)),
            total: response.total,
            page: response.page,
            pageSize: response.pageSize,
            totalPages: response.totalPages,
        };
    }

    private mapSearchResult(item: ArticleSearchResultDto): ArticleSearchResult {
        return {
            id: item.id,
            title: item.title,
            highlightedTitle: item.highlightedTitle ?? undefined,
        };
    }

    private mapFindResponse(response: ArticleFindResponseDto): ArticleFindResult {
        if (response.found) {
            // A found response without an id is a contract violation — surface it
            // rather than silently misclassifying an existing article as missing.
            assertIsDefined(response.articleId, 'Find response marked found but has no articleId');
            return { found: true, articleId: response.articleId };
        }

        return { found: false, canCreate: response.canCreate ?? false, reason: response.reason };
    }

    // Accepts the create response too — it carries the same fields minus `content`.
    private mapSaveResponse(response: Omit<SaveArticleVersionResponseDto, 'content'>): SaveArticleVersionResult {
        return {
            articleId: response.articleId,
            versionId: response.versionId,
            title: response.title,
            author: response.author,
            date: parseDate(response.date),
            approved: response.approved,
        };
    }

    private mapLinkedHereResponse(response: ArticleLinkedHereResponseDto): ArticleLinkedHereResponse {
        return {
            items: response.items.map(item => ({
                id: item.id,
                title: item.title,
                highlightedTitle: item.highlightedTitle ?? undefined,
            })),
            total: response.total,
            page: response.page,
            pageSize: response.pageSize,
            totalPages: response.totalPages,
        };
    }

    private mapHistoryResponse(response: ArticleHistoryResponseDto): ArticleHistoryResponse {
        return {
            items: response.items.map(item => this.mapHistoryItem(item)),
            total: response.total,
            page: response.page,
            pageSize: response.pageSize,
            totalPages: response.totalPages,
        };
    }

    /**
     * Get two versions for diff comparison
     *
     * @param version1 - Primary version ID
     * @param version2 - Optional secondary version ID (auto-detected if omitted)
     * @param kind - Page kind: articles and news share the version endpoints
     * @returns Observable with mapped version pairs
     */
    getVersionPairs(version1: number, version2?: number, kind: PageKind = 'articles'): Observable<VersionPairs> {
        return this.articleApiService.getVersionPairs(version1, version2, kind).pipe(
            map(response => ({
                current: this.mapVersionForDiff(response.current),
                previous: this.mapVersionForDiff(response.previous),
            })),
        );
    }

    private mapHistoryItem(item: ArticleHistoryItemDto): ArticleHistoryItem {
        return {
            versionId: item.versionId,
            articleId: item.articleId,
            title: item.title,
            author: item.author,
            date: parseDate(item.date),
            approved: item.approved,
            isNew: item.new,
            info: item.info,
            comment: item.comment,
            editSize:
                item.addedChars !== undefined && item.removedChars !== undefined
                    ? { added: item.addedChars, removed: item.removedChars }
                    : undefined,
        };
    }

    private mapVersionForDiff(dto: VersionForDiffDto): VersionForDiff {
        return {
            articleId: dto.articleId,
            versionId: dto.versionId,
            content: dto.content,
            author: dto.author,
            date: parseDate(dto.date),
            title: dto.title,
            info: dto.info,
            approved: dto.approved,
            comment: dto.comment ?? '',
        };
    }
}
