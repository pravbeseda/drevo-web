import { AuthService } from '../../../../services/auth/auth.service';
import { ArticleHistoryListComponent } from '../../../../shared/components/article-history-list/article-history-list.component';
import { FiltersSidePanelComponent } from '../../../../shared/components/filters/filters-side-panel/filters-side-panel.component';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { FilterEntry } from '../../../../shared/models/filter.model';
import {
    ArticleHistoryService,
    HistoryFilter,
} from '../../../../shared/services/article-history/article-history.service';
import { HistoryAuthorBannerComponent } from '../../components/history-author-banner/history-author-banner.component';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { PageKind } from '@drevo-web/shared';
import { map } from 'rxjs';

/** The login whose versions the address asks for: `?author=` is how a profile links to the history. */
function authorOf(params: ParamMap): string | undefined {
    return params.get('author') || undefined;
}

const BASE_FILTERS: readonly FilterEntry<HistoryFilter>[] = [
    { key: 'all', label: 'Все' },
    { key: 'unchecked', label: 'Непроверенные' },
];

@Component({
    selector: 'app-page-history',
    imports: [
        ArticleHistoryListComponent,
        FiltersSidePanelComponent,
        HistoryAuthorBannerComponent,
        SidebarActionComponent,
    ],
    templateUrl: './page-history.component.html',
    styleUrl: './page-history.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [ArticleHistoryService],
})
export class PageHistoryComponent implements OnInit {
    private readonly service = inject(ArticleHistoryService);
    private readonly user = toSignal(inject(AuthService).user$);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    /** Whose versions the tab lists, from the route's data. */
    readonly kind = input.required<PageKind>();

    readonly activeFilter = this.service.activeFilter;
    readonly hideCancelled = this.service.hideCancelled;
    readonly author = this.service.author;
    readonly authorName = this.service.authorName;

    /** A reader who may edit adds a news item, as /api/news/create requires; the editor lives at /news/new. */
    readonly canAddNews = computed(() => this.kind() === 'news' && (this.user()?.permissions.canEdit ?? false));

    readonly filters = computed<readonly FilterEntry<HistoryFilter>[]>(() => {
        if (this.service.isAuthenticated() && this.author() === undefined) {
            return [...BASE_FILTERS, { key: 'my', label: 'Мои' }];
        }
        return BASE_FILTERS;
    });

    ngOnInit(): void {
        this.service.init({ kind: this.kind(), author: authorOf(this.route.snapshot.queryParamMap) });
        this.route.queryParamMap
            .pipe(map(authorOf), takeUntilDestroyed(this.destroyRef))
            .subscribe(author => this.service.onAuthorChange(author));
    }

    clearAuthor(): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { author: undefined },
            queryParamsHandling: 'merge',
        });
    }

    onFilterChange(filter: HistoryFilter): void {
        this.service.onFilterChange(filter);
    }

    onHideCancelledChange(value: boolean): void {
        this.service.onHideCancelledChange(value);
    }
}
