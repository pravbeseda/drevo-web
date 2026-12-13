import { ArticleService } from '../../../../services/articles/article.service';
import { diffUrl, versionUrl } from '../../../../shared/helpers/page-kind';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { ApprovalStatus, ArticleHistoryItem, PageKind } from '@drevo-web/shared';
import { ShortDatePipe } from '@drevo-web/ui/short-date';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { StatusIconComponent } from '@drevo-web/ui/status-icon';
import { EMPTY, forkJoin, Observable } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';

const RECENT_EDITS_COUNT = 5;
const SPINNER_DIAMETER = 24;

const KIND_LABELS: Readonly<Record<PageKind, string>> = {
    articles: 'статья',
    news: 'новость',
};

interface RecentEdit {
    readonly key: string;
    readonly title: string;
    readonly kindLabel: string;
    readonly date: Date;
    readonly approved: ApprovalStatus;
    /** The diff, or the version itself when it is the first one and has nothing to compare with. */
    readonly link: string;
}

type EditsState = 'loading' | 'loaded' | 'error';

function recentEdit(kind: PageKind, item: ArticleHistoryItem): RecentEdit {
    return {
        key: `${kind}-${item.versionId}`,
        title: item.title,
        kindLabel: KIND_LABELS[kind],
        date: item.date,
        approved: item.approved,
        link: item.isNew ? versionUrl(kind, item.articleId, item.versionId) : diffUrl(kind, item.versionId),
    };
}

/** The user's newest edits of articles and news together. */
@Component({
    selector: 'app-user-recent-edits',
    imports: [RouterLink, ShortDatePipe, SpinnerComponent, StatusIconComponent],
    templateUrl: './user-recent-edits.component.html',
    styleUrl: './user-recent-edits.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserRecentEditsComponent {
    private readonly articleService = inject(ArticleService);
    private readonly logger = inject(LoggerService).withContext('UserRecentEditsComponent');

    /** The history API filters by login, not by display name. */
    readonly login = input.required<string>();

    private readonly _edits = signal<readonly RecentEdit[]>([]);
    private readonly _state = signal<EditsState>('loading');

    protected readonly edits = this._edits.asReadonly();
    protected readonly isLoading = computed(() => this._state() === 'loading');
    protected readonly hasError = computed(() => this._state() === 'error');
    protected readonly isEmpty = computed(() => this._state() === 'loaded' && this._edits().length === 0);
    protected readonly allEditsQuery = computed(() => ({ author: this.login() }));
    protected readonly spinnerDiameter = SPINNER_DIAMETER;

    constructor() {
        toObservable(this.login)
            .pipe(
                tap(() => this._state.set('loading')),
                switchMap(login =>
                    forkJoin([this.latest('articles', login), this.latest('news', login)]).pipe(
                        map(([articles, news]) =>
                            [...articles, ...news]
                                .sort((a, b) => b.date.getTime() - a.date.getTime())
                                .slice(0, RECENT_EDITS_COUNT),
                        ),
                        catchError((error: unknown) => {
                            this.logger.error('Failed to load the recent edits', { login, error });
                            this._state.set('error');
                            return EMPTY;
                        }),
                    ),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(edits => {
                this._edits.set(edits);
                this._state.set('loaded');
            });
    }

    private latest(kind: PageKind, login: string): Observable<readonly RecentEdit[]> {
        return this.articleService
            .getArticlesHistory({ author: login, pageSize: RECENT_EDITS_COUNT }, kind)
            .pipe(map(response => response.items.map(item => recentEdit(kind, item))));
    }
}
