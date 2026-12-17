import { PicturePreloadService } from '../../../services/pictures/picture-preload.service';
import { PictureService } from '../../../services/pictures/picture.service';
import { mergePage } from '../../../shared/helpers/merge-page';
import { buildRows, PictureRow } from './picture-row-builder';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Logger, LoggerService } from '@drevo-web/core';
import { Picture, PictureListResponse } from '@drevo-web/shared';
import {
    catchError,
    distinctUntilChanged,
    EMPTY,
    finalize,
    map,
    Observable,
    of,
    startWith,
    Subject,
    switchMap,
    takeUntil,
    tap,
    timer,
} from 'rxjs';

const DEBOUNCE_TIME_MS = 500;
const TARGET_ROW_HEIGHT = 200;

@Injectable()
export class PictureStateService {
    private readonly pictureService = inject(PictureService);
    private readonly picturePreload = inject(PicturePreloadService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly logger: Logger = inject(LoggerService).withContext('PicturesStateService');

    private readonly _pictures = signal<readonly Picture[]>([]);
    private readonly _isLoading = signal(false);
    private readonly _isLoadingMore = signal(false);
    private readonly _totalItems = signal(0);
    private readonly _currentPage = signal(1);
    private readonly _totalPages = signal(0);
    private readonly _containerWidth = signal(0);
    private readonly _searchQuery = signal('');

    private readonly searchSubject = new Subject<string>();
    private readonly queryChangedSubject = new Subject<void>();
    // Set from a real query change until its first page arrives: loadMore would number pages by the old list.
    private awaitingFirstPage = false;

    readonly isLoading = this._isLoading.asReadonly();
    readonly isLoadingMore = this._isLoadingMore.asReadonly();
    readonly totalItems = this._totalItems.asReadonly();
    readonly searchQuery = this._searchQuery.asReadonly();

    readonly rows = computed<readonly PictureRow[]>(() => {
        const pictures = this._pictures();
        const width = this._containerWidth();
        if (width <= 0 || pictures.length === 0) {
            return [];
        }
        return buildRows(pictures, width, TARGET_ROW_HEIGHT);
    });

    readonly totalRows = computed(() => {
        const total = this._totalItems();
        const loaded = this._pictures().length;
        const rowCount = this.rows().length;
        if (loaded === 0 || total === 0) return 0;
        // Estimate total rows based on ratio
        return Math.ceil((total / loaded) * rowCount);
    });

    readonly hasResults = computed(() => this._pictures().length > 0 && !this._isLoading());
    readonly showNoResults = computed(
        () =>
            this._searchQuery().length > 0 &&
            !this._isLoading() &&
            this._totalItems() === 0 &&
            this._pictures().length === 0,
    );

    readonly trackByFn = (_index: number, row: PictureRow): string => row.items.map(item => item.picture.id).join(',');

    init(): void {
        this.searchSubject
            .pipe(
                startWith(''),
                map(query => query.trim()),
                distinctUntilChanged(),
                tap(() => {
                    this.awaitingFirstPage = true;
                    this.queryChangedSubject.next();
                }),
                // The pause sits inside switchMap, so a query change drops the previous search before it answers.
                switchMap(query => timer(DEBOUNCE_TIME_MS).pipe(switchMap(() => this.searchFirstPage(query)))),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(response => {
                this._pictures.set(response.items);
                this._totalPages.set(response.totalPages);
                this._totalItems.set(response.total);
                this._isLoading.set(false);
                this.awaitingFirstPage = false;
            });
    }

    onSearchChange(value: string): void {
        this._searchQuery.set(value);
        this.searchSubject.next(value);
    }

    onContainerResize(width: number): void {
        this._containerWidth.set(width);
    }

    loadMore(): void {
        if (this._isLoadingMore() || this.awaitingFirstPage) {
            return;
        }

        if (this._currentPage() >= this._totalPages()) {
            return;
        }

        const nextPage = this._currentPage() + 1;
        this._isLoadingMore.set(true);

        this.pictureService
            .getPictures({ query: this._searchQuery(), page: nextPage })
            .pipe(
                catchError((error: unknown) => {
                    this.logger.error('Failed to load more pictures', error);
                    return EMPTY;
                }),
                switchMap(response => this.picturePreload.whenThumbnailsLoaded(response)),
                takeUntil(this.queryChangedSubject),
                finalize(() => this._isLoadingMore.set(false)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(response => {
                this._pictures.update(pictures => mergePage(pictures, response.items, picture => picture.id));
                this._currentPage.set(nextPage);
                this._totalPages.set(response.totalPages);
                this._totalItems.set(response.total);
            });
    }

    private searchFirstPage(query: string): Observable<Pick<PictureListResponse, 'items' | 'total' | 'totalPages'>> {
        this._isLoading.set(true);
        this._currentPage.set(1);
        this.logger.info('Searching pictures', { query });
        return this.pictureService.getPictures({ query, page: 1 }).pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to load pictures', error);
                return of({ items: [], total: 0, totalPages: 0 });
            }),
        );
    }
}
