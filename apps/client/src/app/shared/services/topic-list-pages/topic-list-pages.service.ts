import { ForumMessageRemovalService } from '../../../services/forum/forum-message-removal.service';
import { ForumPostingService } from '../../../services/forum/forum-posting.service';
import { ForumReadService } from '../../../services/forum/forum-read.service';
import { mergePage } from '../../helpers/merge-page';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoggerService } from '@drevo-web/core';
import { ForumTopic, ForumTopicListResponse } from '@drevo-web/shared';
import { EMPTY, Observable, Subject, merge } from 'rxjs';
import { catchError, filter, switchMap, tap } from 'rxjs/operators';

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
    private readonly refreshSubject = new Subject<void>();

    private readonly _items = signal<readonly ForumTopic[]>([]);
    private readonly _total = signal(0);
    private readonly _loadState = signal<TopicListLoadState>('idle');
    private lastPage = 0;
    private totalPages = 0;

    readonly items = this._items.asReadonly();
    readonly total = this._total.asReadonly();
    readonly loadState = this._loadState.asReadonly();

    constructor() {
        this.resetSubject
            .pipe(
                // A new list drops the loads still in flight for the previous one.
                switchMap(fetchPage =>
                    merge(
                        this.nextPageSubject.pipe(switchMap(() => this.loadNextPage(fetchPage))),
                        this.refreshSubject.pipe(switchMap(() => this.refreshFirstPage(fetchPage))),
                    ),
                ),
                takeUntilDestroyed(),
            )
            .subscribe();
        inject(ForumPostingService)
            .posted$.pipe(
                // A reply that waits for a moderator leaves the list as it is.
                filter(({ edited, approved }) => edited || approved),
                takeUntilDestroyed(),
            )
            .subscribe(() => this.refresh());
        inject(ForumMessageRemovalService)
            .removed$.pipe(takeUntilDestroyed())
            // The row of a topic quotes its last message, which may be the deleted one.
            .subscribe(({ topicId, opensTopic }) => (opensTopic ? this.remove(topicId) : this.refresh()));
    }

    /** Starts over from the first page, or from nothing when there is no list to page through. */
    reset(firstPage: ForumTopicListResponse | undefined, fetchPage: TopicPageFetch): void {
        this.forgetReadStates(firstPage?.items ?? []);
        this._items.set(firstPage?.items ?? []);
        this._total.set(firstPage?.total ?? 0);
        this._loadState.set('idle');
        this.lastPage = firstPage?.page ?? 0;
        this.totalPages = firstPage?.totalPages ?? 0;
        this.resetSubject.next(fetchPage);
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

    /**
     * Loads the first page again — after the reader posted, which moves the topic up to it.
     * The rows loaded below stay, and so does the reader's place among them.
     */
    private refresh(): void {
        if (this.lastPage === 0) {
            return;
        }

        this.refreshSubject.next();
        if (this._loadState() === 'loading') {
            // Asked for before the post, the page in flight would bring the old rows back.
            this.requestNextPage();
        }
    }

    /**
     * Takes a deleted topic out. Every topic below it moves up by one, so the
     * first page and the last loaded one are due again for those that moved onto them.
     */
    private remove(topicId: number): void {
        this._items.update(items => items.filter(item => item.id !== topicId));
        if (this.lastPage > 1) {
            this.lastPage -= 1;
        }
        this.refresh();
    }

    /** The rows just loaded count every read reported before them. */
    private forgetReadStates(items: readonly ForumTopic[]): void {
        this.forumReadService.forget(items.map(item => item.id));
    }

    private requestNextPage(): void {
        this._loadState.set('loading');
        this.nextPageSubject.next();
    }

    private loadNextPage(fetchPage: TopicPageFetch): Observable<ForumTopicListResponse> {
        return fetchPage(this.lastPage + 1).pipe(
            tap(page => this.appendPage(page)),
            catchError((error: unknown) => {
                this.logger.error('Failed to load more forum topics', error);
                this._loadState.set('failed');
                return EMPTY;
            }),
        );
    }

    private refreshFirstPage(fetchPage: TopicPageFetch): Observable<ForumTopicListResponse> {
        return fetchPage(1).pipe(
            tap(firstPage => this.applyRefreshed(firstPage)),
            catchError((error: unknown) => {
                this.logger.error('Failed to refresh forum topics', error);
                return EMPTY;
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

    private appendPage(response: ForumTopicListResponse): void {
        this.forgetReadStates(response.items);
        this._items.update(items => mergePage(items, response.items, item => item.id));
        this._total.set(response.total);
        this._loadState.set('idle');
        this.lastPage = response.page;
        this.totalPages = response.totalPages;
    }
}
