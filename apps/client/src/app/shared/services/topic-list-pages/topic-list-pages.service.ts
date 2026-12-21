import { ForumReadService } from '../../../services/forum/forum-read.service';
import { mergePage } from '../../helpers/merge-page';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoggerService } from '@drevo-web/core';
import { ForumTopicListItem, ForumTopicListResponse } from '@drevo-web/shared';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { catchError, concatMap, switchMap, takeUntil } from 'rxjs/operators';

/**
 * Where the end of the list stands. A failed end waits for the reader's retry:
 * it is still on screen, so loading on sight would retry in a loop.
 */
export type TopicListLoadState = 'idle' | 'loading' | 'failed';

export type TopicPageFetch = (page: number) => Observable<ForumTopicListResponse>;

/**
 * The pages of a topic list loaded so far. The owner loads the first page —
 * it decides what an empty or a failed first page means — and hands it over;
 * the pages after it are loaded here as the reader scrolls.
 *
 * Component-scoped: each list pages on its own.
 */
@Injectable()
export class TopicListPagesService {
    private readonly logger = inject(LoggerService).withContext('TopicListPagesService');
    private readonly forumReadService = inject(ForumReadService);
    private readonly resetSubject = new Subject<TopicPageFetch>();
    private readonly nextPageSubject = new Subject<void>();
    private readonly refreshSubject = new Subject<TopicPageFetch>();

    private readonly _items = signal<readonly ForumTopicListItem[]>([]);
    private readonly _total = signal(0);
    private readonly _loadState = signal<TopicListLoadState>('idle');
    private lastPage = 0;
    private totalPages = 0;
    /** How the list on screen pages; absent while there is no list. */
    private fetchPage: TopicPageFetch | undefined;

    readonly items = this._items.asReadonly();
    readonly total = this._total.asReadonly();
    readonly loadState = this._loadState.asReadonly();

    constructor() {
        this.resetSubject
            .pipe(
                // A new list drops the page still in flight for the previous one.
                switchMap(fetchPage => this.nextPageSubject.pipe(concatMap(() => this.fetchNextPage(fetchPage)))),
                takeUntilDestroyed(),
            )
            .subscribe(response => this.appendPage(response));

        this.refreshSubject
            .pipe(
                switchMap(fetchPage =>
                    fetchPage(1).pipe(
                        // A list reset in the meantime — the reader moved on — is not this refresh's to change.
                        takeUntil(this.resetSubject),
                        catchError((error: unknown) => {
                            this.logger.error('Failed to refresh forum topics', error);
                            return EMPTY;
                        }),
                    ),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(firstPage => this.applyRefreshed(firstPage));
    }

    /** Starts over from the first page, or from nothing when there is no list to page through. */
    reset(firstPage: ForumTopicListResponse | undefined, fetchPage: TopicPageFetch): void {
        this.forgetReadStates(firstPage?.items ?? []);
        this._items.set(firstPage?.items ?? []);
        this._total.set(firstPage?.total ?? 0);
        this._loadState.set('idle');
        this.lastPage = firstPage?.page ?? 0;
        this.totalPages = firstPage?.totalPages ?? 0;
        this.fetchPage = firstPage ? fetchPage : undefined;
        this.resetSubject.next(fetchPage);
    }

    /**
     * Loads the first page again — after the reader posted, which moves the topic up to it.
     * The rows loaded below stay, and so does the reader's place among them.
     */
    refresh(): void {
        if (this.fetchPage) {
            this.refreshSubject.next(this.fetchPage);
        }
    }

    loadMore(): void {
        if (this._loadState() === 'idle' && this.lastPage < this.totalPages) {
            this.requestNextPage();
        }
    }

    retry(): void {
        if (this._loadState() === 'failed') {
            this.requestNextPage();
        }
    }

    /** The rows just loaded count every read reported before them. */
    private forgetReadStates(items: readonly ForumTopicListItem[]): void {
        this.forumReadService.forget(items.map(item => item.id));
    }

    private requestNextPage(): void {
        this._loadState.set('loading');
        this.nextPageSubject.next();
    }

    private fetchNextPage(fetchPage: TopicPageFetch): Observable<ForumTopicListResponse | undefined> {
        return fetchPage(this.lastPage + 1).pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to load more forum topics', error);
                return of(undefined);
            }),
        );
    }

    private applyRefreshed(firstPage: ForumTopicListResponse): void {
        const refreshedIds = new Set(firstPage.items.map(item => item.id));

        this.forgetReadStates(firstPage.items);
        this._items.update(items => [...firstPage.items, ...items.filter(item => !refreshedIds.has(item.id))]);
        this._total.set(firstPage.total);
        this.totalPages = firstPage.totalPages;
    }

    private appendPage(response: ForumTopicListResponse | undefined): void {
        if (!response) {
            this._loadState.set('failed');
            return;
        }

        this.forgetReadStates(response.items);
        this._items.update(items => mergePage(items, response.items, item => item.id));
        this._total.set(response.total);
        this._loadState.set('idle');
        this.lastPage = response.page;
        this.totalPages = response.totalPages;
    }
}
