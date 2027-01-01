import { AuthService } from '../../../../services/auth/auth.service';
import { User } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { BehaviorSubject } from 'rxjs';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { ArticleHistoryService } from '../../../../shared/services/article-history/article-history.service';
import { PageHistoryComponent } from './page-history.component';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { mockLoggerProvider } from '@drevo-web/core/testing';

const user = new BehaviorSubject<User | undefined>(undefined);
const queryParams = new BehaviorSubject<ParamMap>(convertToParamMap({}));

describe('PageHistoryComponent', () => {
    let spectator: Spectator<PageHistoryComponent>;

    const mockService = {
        init: jest.fn(),
        author: signal<string | undefined>(undefined),
        authorName: signal<string | undefined>(undefined),
        onAuthorChange: jest.fn(),
        isLoading: signal(false),
        isLoadingMore: signal(false),
        activeFilter: signal('all' as const),
        hasError: signal(false),
        isAuthenticated: signal(true),
        hasItems: signal(false),
        displayItems: signal([]),
        displayTotalItems: signal(0),
        onFilterChange: jest.fn(),
        onHideCancelledChange: jest.fn(),
        hideCancelled: signal(false),
        onLoadMore: jest.fn(),
    };

    const createComponent = createComponentFactory({
        component: PageHistoryComponent,
        componentProviders: [
            {
                provide: ArticleHistoryService,
                useValue: mockService,
            },
        ],
        providers: [
            { provide: AuthService, useFactory: () => ({ user$: user.asObservable() }) },
            {
                provide: ActivatedRoute,
                useFactory: () => ({
                    queryParamMap: queryParams.asObservable(),
                    snapshot: {
                        get queryParamMap() {
                            return queryParams.value;
                        },
                    },
                }),
            },
            mockProvider(Router),
            mockLoggerProvider(),
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        user.next(createMockUser({ permissions: { canEdit: true } }));
        queryParams.next(convertToParamMap({}));
        mockService.author.set(undefined);
        mockService.authorName.set(undefined);
        jest.clearAllMocks();
        spectator = createComponent({ props: { kind: 'articles' } });
    });

    it('should create', () => {
        spectator.detectChanges();
        expect(spectator.component).toBeTruthy();
    });

    it('should list the versions of the kind the route names', () => {
        spectator.detectChanges();
        expect(mockService.init).toHaveBeenCalledWith({ kind: 'articles' });
    });

    it('should list news versions on the news tab', () => {
        spectator = createComponent({ props: { kind: 'news' } });
        spectator.detectChanges();
        expect(mockService.init).toHaveBeenLastCalledWith({ kind: 'news' });
    });

    it('should render article-history-list', () => {
        spectator.detectChanges();
        expect(spectator.query('app-article-history-list')).toBeTruthy();
    });

    it('should render filters-side-panel', () => {
        spectator.detectChanges();
        expect(spectator.query('app-filters-side-panel')).toBeTruthy();
    });

    it('should delegate onFilterChange to service', () => {
        spectator.detectChanges();

        spectator.component.onFilterChange('unchecked');

        expect(mockService.onFilterChange).toHaveBeenCalledWith('unchecked');
    });

    it('should expose activeFilter from service', () => {
        spectator.detectChanges();
        expect(spectator.component.activeFilter()).toBe('all');
    });

    describe('adding a news item', () => {
        const addAction = (): SidebarActionComponent | undefined =>
            spectator.queryAll(SidebarActionComponent).find(action => action.label() === 'Добавить новость');

        it('is offered on the news tab, opening the news editor', () => {
            spectator = createComponent({ props: { kind: 'news' } });
            spectator.detectChanges();

            expect(addAction()?.link()).toBe('/news/new');
        });

        it('is not offered on the articles tab', () => {
            spectator.detectChanges();

            expect(addAction()).toBeUndefined();
        });

        it('is not offered to a reader who may not edit, a guest or an account not yet activated', () => {
            user.next(createMockUser({ permissions: { canEdit: false } }));
            spectator = createComponent({ props: { kind: 'news' } });
            spectator.detectChanges();

            expect(addAction()).toBeUndefined();
        });
    });

    describe('one author', () => {
        it('should list the versions of the author the address names', () => {
            queryParams.next(convertToParamMap({ author: 'nikolaya' }));
            spectator.detectChanges();

            expect(mockService.init).toHaveBeenCalledWith({ kind: 'articles', author: 'nikolaya' });
        });

        it('should list every author when the address names an empty one', () => {
            queryParams.next(convertToParamMap({ author: '' }));
            spectator.detectChanges();

            expect(mockService.init).toHaveBeenCalledWith({ kind: 'articles', author: undefined });
        });

        it('should follow the author as the address changes', () => {
            queryParams.next(convertToParamMap({ author: 'nikolaya' }));
            spectator.detectChanges();

            queryParams.next(convertToParamMap({}));

            expect(mockService.onAuthorChange).toHaveBeenLastCalledWith(undefined);
        });

        it('should say whose versions are listed', () => {
            mockService.authorName.set('Николай А.');
            spectator.detectChanges();

            expect(spectator.query('[data-testid="history-author-banner"]')).toHaveText('Николай А.');
        });

        it('should say nothing while every author is listed', () => {
            spectator.detectChanges();

            expect(spectator.query('[data-testid="history-author-banner"]')).not.toExist();
        });

        it('should not offer the reader’s own versions beside another author’s', () => {
            mockService.author.set('nikolaya');
            spectator.detectChanges();

            expect(spectator.component.filters()).not.toContainEqual(expect.objectContaining({ key: 'my' }));
        });

        it('should drop the author from the address when the banner is closed', () => {
            mockService.authorName.set('Николай А.');
            spectator.detectChanges();

            spectator.click('[data-testid="history-author-clear"]');

            expect(spectator.inject(Router).navigate).toHaveBeenCalledWith([], {
                relativeTo: spectator.inject(ActivatedRoute),
                queryParams: { author: undefined },
                queryParamsHandling: 'merge',
            });
        });
    });
});
