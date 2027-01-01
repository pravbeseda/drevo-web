import { ArticleService } from '../../../services/articles/article.service';
import { AuthService } from '../../../services/auth/auth.service';
import { InworkService } from '../../../services/inwork/inwork.service';
import { ReviewService } from '../../../services/reviews/review.service';
import { UserProfileService } from '../../../services/users/user-profile.service';
import { mergePage } from '../../helpers/merge-page';
import { skipNotFoundToast } from '../../helpers/resolve-failure';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { LoggerService, NotificationService, StorageService } from '@drevo-web/core';
import {
    ApprovalStatus,
    ArticleHistoryItem,
    ArticleHistoryParams,
    ArticleHistoryResponse,
    formatDateHeader,
    InworkItem,
    ModerationResult,
    PageKind,
    REVIEW_TARGET,
    ReviewSummary,
    UserProfile,
} from '@drevo-web/shared';
import {
    catchError,
    concatMap,
    EMPTY,
    filter,
    map,
    Observable,
    of,
    startWith,
    Subject,
    switchMap,
    tap,
    throwError,
} from 'rxjs';

export type HistoryFilter =
    'all' | 'unchecked' | 'unfinished' | 'unmarked' | 'outside_dictionaries' | 'required' | 'my';

export type HistoryDisplayItem =
    | { readonly type: 'header'; readonly date: string }
    | { readonly type: 'version'; readonly data: ArticleHistoryItem }
    | { readonly type: 'inwork-header' }
    | { readonly type: 'inwork-item'; readonly data: InworkItem; readonly isOwn: boolean };

/**
 * Builds display items with date headers inserted between date groups.
 *
 * @param items - Flat list of history items sorted by date descending
 * @param referenceDate - Date used for relative date formatting (e.g. "Сегодня")
 * @returns Items interleaved with date group headers
 */
export function buildDisplayItems(
    items: readonly ArticleHistoryItem[],
    referenceDate: Date,
): readonly HistoryDisplayItem[] {
    if (items.length === 0) return [];

    const result: HistoryDisplayItem[] = [];
    let lastDateKey = '';

    for (const item of items) {
        const dateKey = formatDateHeader(item.date, referenceDate);
        if (dateKey !== lastDateKey) {
            result.push({ type: 'header', date: dateKey });
            lastDateKey = dateKey;
        }
        result.push({ type: 'version', data: item });
    }

    return result;
}

export const trackByFn = (_index: number, item: HistoryDisplayItem): string => {
    if (item.type === 'header') return `header-${item.date}`;
    if (item.type === 'inwork-header') return 'inwork-header';
    if (item.type === 'inwork-item') return `inwork-${item.data.title}-${item.data.author}`;
    return `version-${item.data.versionId}`;
};

/** Whether a loaded page replaces the list on screen or extends it. */
type HistoryLoad = 'replace' | 'append';

interface HistoryPage {
    readonly load: HistoryLoad;
    readonly response: ArticleHistoryResponse;
}

const HIDE_CANCELLED_STORAGE_KEY = 'history.hideCancelled';
// shortcut: re-reads only the article's latest 100 versions (the backend's max page); page further if a pending version can sit deeper.
const ARTICLE_REFRESH_PAGE_SIZE = 100;
const NOT_FOUND_STATUS = 404;
const NO_VERSIONS: ArticleHistoryResponse = { items: [], total: 0, page: 1, pageSize: 0, totalPages: 1 };

export interface ArticleHistoryConfig {
    readonly articleId?: Signal<number | undefined>;
    /** Whose versions to list; articles by default. */
    readonly kind?: PageKind;
    /** The login of the one author to list; every author when absent. */
    readonly author?: string;
}

@Injectable()
export class ArticleHistoryService {
    private readonly destroyRef = inject(DestroyRef);
    private readonly articleService = inject(ArticleService);
    private readonly authService = inject(AuthService);
    private readonly inworkService = inject(InworkService);
    private readonly notificationService = inject(NotificationService);
    private readonly storageService = inject(StorageService);
    private readonly reviewService = inject(ReviewService);
    private readonly userProfileService = inject(UserProfileService);
    private readonly logger = inject(LoggerService).withContext('ArticleHistoryService');

    private readonly _historyItems = signal<readonly ArticleHistoryItem[]>([]);
    private readonly _inworkItems = signal<readonly InworkItem[]>([]);
    private readonly _isLoading = signal(false);
    private readonly _isLoadingMore = signal(false);
    private readonly _totalItems = signal(0);
    private readonly _currentPage = signal(1);
    private readonly _totalPages = signal(0);
    private readonly _pageSize = signal(0);
    private readonly _activeFilter = signal<HistoryFilter>('all');
    private readonly _hideCancelled = signal(false);
    private readonly _hasError = signal(false);
    private readonly _referenceDate = signal(new Date());
    private readonly _reviewSummaries = signal<ReadonlyMap<number, ReviewSummary>>(new Map());
    private readonly _loadSummariesSubject = new Subject<readonly number[]>();
    private readonly _resetSummariesSubject = new Subject<void>();
    private readonly _historyLoadSubject = new Subject<HistoryLoad>();
    private readonly _inworkLoadSubject = new Subject<void>();
    private readonly _kind = signal<PageKind>('articles');
    private readonly _author = signal<string | undefined>(undefined);
    private readonly _authorProfile = signal<UserProfile | undefined>(undefined);

    private articleId?: Signal<number | undefined>;
    /** The pending versions on screen when the last page came: fewer now means some were decided since. */
    private pendingAtLastPage = 0;

    readonly isLoading = this._isLoading.asReadonly();
    readonly isLoadingMore = this._isLoadingMore.asReadonly();
    readonly activeFilter = this._activeFilter.asReadonly();
    readonly hideCancelled = this._hideCancelled.asReadonly();
    readonly hasError = this._hasError.asReadonly();
    readonly reviewSummaries = this._reviewSummaries.asReadonly();
    readonly kind = this._kind.asReadonly();
    readonly author = this._author.asReadonly();
    /** The login stands in for the name until it arrives, and when nobody has the login. */
    readonly authorName = computed(() => this._authorProfile()?.name ?? this._author());

    private readonly currentUser = toSignal(this.authService.user$);

    readonly isAuthenticated = computed(() => !!this.currentUser());
    readonly hasItems = computed(() => this._historyItems().length > 0 || this._inworkItems().length > 0);

    readonly displayItems = computed<readonly HistoryDisplayItem[]>(() => {
        const historyItems = buildDisplayItems(this._historyItems(), this._referenceDate());
        const inworkItems = this._inworkItems();

        if (inworkItems.length === 0) return historyItems;

        const currentName = this.currentUser()?.name;
        const inworkDisplayItems: HistoryDisplayItem[] = [
            { type: 'inwork-header' },
            ...inworkItems.map(item => ({
                type: 'inwork-item' as const,
                data: item,
                isOwn: item.author === currentName,
            })),
        ];

        return [...inworkDisplayItems, ...historyItems];
    });

    readonly displayTotalItems = computed(() => {
        const loaded = this.displayItems().length;
        if (this._currentPage() >= this._totalPages()) return loaded;
        // Decided versions stay on screen but leave the total, so it can fall short of the rows while pages remain.
        return loaded + Math.max(this._totalItems() - this._historyItems().length, 1);
    });

    readonly inworkVersionIds = computed(
        () =>
            new Set(
                this._inworkItems()
                    .filter(item => item.id > 0)
                    .map(item => item.id),
            ),
    );

    constructor() {
        // switchMap cancels in-flight requests on reset. concatMap keeps page loads
        // accumulating and answers them in the order they were asked: a reload of
        // one version must not be overwritten by a page asked before the vote.
        this._resetSummariesSubject
            .pipe(
                startWith(undefined),
                switchMap(() =>
                    this._loadSummariesSubject.pipe(
                        concatMap(versionIds =>
                            this.reviewService.getSummary(REVIEW_TARGET[this._kind()], versionIds).pipe(
                                map(summaries => ({ versionIds, summaries })),
                                catchError((error: unknown) => {
                                    this.logger.info('Review summaries unavailable, skipping badges', { error });
                                    return EMPTY;
                                }),
                            ),
                        ),
                    ),
                ),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(({ versionIds, summaries }) => this.replaceReviewSummaries(versionIds, summaries));

        this.reviewService.reviewsChanged$
            .pipe(
                filter(change => change.type === REVIEW_TARGET[this._kind()]),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(change => this.loadReviewSummaries([change.versionId]));

        // switchMap drops the answer of whatever was loading when a newer load starts.
        this._historyLoadSubject
            .pipe(
                switchMap(load => this.fetchHistory(load)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(page => this.applyHistoryPage(page));

        this._inworkLoadSubject
            .pipe(
                switchMap(() => this.fetchInwork()),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(items => this._inworkItems.set(items));
    }

    init(config?: ArticleHistoryConfig): void {
        this.articleId = config?.articleId;
        this._kind.set(config?.kind ?? 'articles');
        this._author.set(config?.author);
        this._hideCancelled.set(this.storageService.get<boolean>(HIDE_CANCELLED_STORAGE_KEY) ?? false);
        this.loadInworkIfNeeded();
        this.loadHistory('replace');
    }

    onFilterChange(filter: HistoryFilter): void {
        if (this._activeFilter() === filter) return;
        this._activeFilter.set(filter);
        this.startOver();
        this.logger.info('Filter changed', { filter });
        this.loadInworkIfNeeded();
        this.loadHistory('replace');
    }

    /** Another author's versions are never the reader's own, so «Мои» gives way to «Все». */
    onAuthorChange(author: string | undefined): void {
        if (this._author() === author) return;
        this._author.set(author);
        this._authorProfile.set(undefined);
        if (author !== undefined && this._activeFilter() === 'my') {
            this._activeFilter.set('all');
        }
        this.startOver();
        this.logger.info('Author changed', { author });
        this.loadInworkIfNeeded();
        this.loadHistory('replace');
    }

    onHideCancelledChange(value: boolean): void {
        this._hideCancelled.set(value);
        this.storageService.set(HIDE_CANCELLED_STORAGE_KEY, value);
        this.startOver();
        this.logger.info('Hide cancelled changed', { hideCancelled: value });
        this.loadHistory('replace');
    }

    onLoadMore(): void {
        if (this._isLoading() || this._isLoadingMore()) return;
        if (this._currentPage() >= this._totalPages()) return;

        this.loadHistory('append');
    }

    onCancelInwork(title: string): void {
        this.inworkService
            .clearEditing(title)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: () => {
                    this._inworkItems.update(items => items.filter(item => item.title !== title));
                    this.logger.info('Cleared inwork editing mark', { title });
                },
                error: (err: unknown) => {
                    this.logger.error('Failed to clear editing mark', err);
                    this.notificationService.error('Не удалось снять метку редактирования');
                },
            });
    }

    applyModeration(result: ModerationResult): void {
        this.patchItems([result]);
        this.refreshArticle(result.articleId);
    }

    /** Approving a version approves the article's earlier pending ones on the backend too, so re-read them. */
    private refreshArticle(articleId: number): void {
        this.articleService
            .getArticlesHistory({ articleId, pageSize: ARTICLE_REFRESH_PAGE_SIZE }, this._kind())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: response => this.patchItems(response.items),
                error: (error: unknown) => this.logger.error('Failed to refresh the moderated article', error),
            });
    }

    /** A moderation result brings the decision only; a re-read row also brings its recounted edit size. */
    private patchItems(
        updates: readonly (Pick<ArticleHistoryItem, 'versionId'> & Partial<ArticleHistoryItem>)[],
    ): void {
        const byId = new Map(updates.map(update => [update.versionId, update]));
        this._historyItems.update(items =>
            items.map(item => {
                const update = byId.get(item.versionId);
                return update ? { ...item, ...update } : item;
            }),
        );
    }

    private resetReviewSummaries(): void {
        this._reviewSummaries.set(new Map());
        this._resetSummariesSubject.next();
    }

    private loadReviewSummaries(versionIds: readonly number[]): void {
        if (versionIds.length === 0) return;
        this._loadSummariesSubject.next(versionIds);
    }

    /** The API leaves out a version with nothing to show, so a requested one it did not return loses its summary. */
    private replaceReviewSummaries(versionIds: readonly number[], summaries: readonly ReviewSummary[]): void {
        this._reviewSummaries.update(current => {
            const next = new Map(current);
            for (const versionId of versionIds) {
                next.delete(versionId);
            }
            for (const summary of summaries) {
                next.set(summary.versionId, summary);
            }
            return next;
        });
    }

    private startOver(): void {
        this._historyItems.set([]);
        this._totalPages.set(0);
        this._totalItems.set(0);
        this.resetReviewSummaries();
    }

    private loadInworkIfNeeded(): void {
        this._inworkLoadSubject.next();
    }

    private fetchInwork(): Observable<readonly InworkItem[]> {
        // The editing marks are kept for articles only, and name no author.
        if (this.articleId || this._author() || this._kind() !== 'articles' || this._activeFilter() !== 'all') {
            return of([]);
        }

        return this.inworkService.getInworkList();
    }

    private loadHistory(load: HistoryLoad): void {
        if (load === 'append') {
            this._isLoadingMore.set(true);
        } else {
            this._isLoading.set(true);
        }

        this._hasError.set(false);
        this._historyLoadSubject.next(load);
    }

    private fetchHistory(load: HistoryLoad): Observable<HistoryPage> {
        const params = this.buildParams(load === 'append' ? this.nextPage() : 1);
        if (!params) {
            this._isLoading.set(false);
            this._isLoadingMore.set(false);
            return EMPTY;
        }

        return this.fetchVersions(params).pipe(
            map(response => ({ load, response })),
            catchError((error: unknown) => {
                this.logger.error('Failed to load article history', error);
                if (load === 'append') {
                    this._isLoadingMore.set(false);
                } else {
                    this._isLoading.set(false);
                    this._hasError.set(true);
                }
                return EMPTY;
            }),
        );
    }

    private fetchVersions(params: ArticleHistoryParams): Observable<ArticleHistoryResponse> {
        const login = this._author();
        if (login === undefined) {
            return this.articleService.getArticlesHistory(params, this._kind());
        }

        return this.findAuthor(login).pipe(
            switchMap(author =>
                author
                    ? this.articleService.getArticlesHistory({ ...params, authorId: author.id }, this._kind())
                    : of(NO_VERSIONS),
            ),
        );
    }

    /** The address names a login, and the history is filtered by the id of the account; undefined when nobody has it. */
    private findAuthor(login: string): Observable<UserProfile | undefined> {
        const known = this._authorProfile();
        if (known) {
            return of(known);
        }

        return this.userProfileService.getByLogin(login, skipNotFoundToast()).pipe(
            tap(profile => this._authorProfile.set(profile)),
            catchError((error: unknown) =>
                error instanceof HttpErrorResponse && error.status === NOT_FOUND_STATUS
                    ? of(undefined)
                    : throwError(() => error),
            ),
        );
    }

    private applyHistoryPage({ load, response }: HistoryPage): void {
        if (load === 'append') {
            this._historyItems.update(items => mergePage(items, response.items, item => item.versionId));
        } else {
            this._historyItems.set(response.items);
            this._referenceDate.set(new Date());
        }
        this.pendingAtLastPage = this.countPending();
        this._currentPage.set(response.page);
        this._pageSize.set(response.pageSize);
        this._totalPages.set(response.totalPages);
        this._totalItems.set(response.total);
        this._isLoading.set(false);
        this._isLoadingMore.set(false);
        this.loadReviewSummaries(response.items.map(item => item.versionId));
    }

    /** Under «Непроверенные» the server drops the decided versions, so the rows after them move up onto loaded pages. */
    private nextPage(): number {
        const dropped = this._activeFilter() === 'unchecked' ? this.pendingAtLastPage - this.countPending() : 0;
        return Math.max(1, this._currentPage() + 1 - Math.ceil(dropped / this._pageSize()));
    }

    private countPending(): number {
        return this._historyItems().filter(item => item.approved === ApprovalStatus.Pending).length;
    }

    private buildParams(page: number): ArticleHistoryParams | undefined {
        let base: ArticleHistoryParams = {
            page,
            excludeCancelled: this._hideCancelled() || undefined,
        };

        if (this.articleId) {
            const id = this.articleId();
            if (!id) {
                this.logger.error('Cannot load history: article ID not available');
                return undefined;
            }
            base = { ...base, articleId: id };
        }

        const filter = this._activeFilter();
        if (filter === 'unchecked') {
            return { ...base, approved: ApprovalStatus.Pending };
        }
        if (
            filter === 'unfinished' ||
            filter === 'unmarked' ||
            filter === 'outside_dictionaries' ||
            filter === 'required'
        ) {
            this.logger.info('Filter not yet supported by backend', {
                filter,
            });
            return base;
        }
        if (filter === 'my') {
            const user = this.currentUser();
            if (!user) {
                this.logger.error('Cannot filter by author: user not loaded');
                return undefined;
            }
            return { ...base, authorId: user.id };
        }

        return base;
    }
}
