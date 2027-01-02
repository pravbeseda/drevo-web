import { PageSidebarActionsComponent } from '../page-sidebar-actions/page-sidebar-actions.component';
import { ArticleService } from '../../../services/articles';
import { PageContext } from '../../services/page-context/page-context';
import { createRouteSnapshot } from '../../testing/route-testing.helper';
import { RemarksFlagService } from '../../../services/remarks/remarks-flag.service';
import { RemarkService } from '../../../services/remarks/remark.service';
import { createReviewBlockStubs } from '../review-block/review-block.testing';
import { PageRemarksComponent } from '../remarks/page-remarks/page-remarks.component';
import { UserLinkComponent } from '../user-link/user-link.component';
import { PageVersionTabComponent } from './page-version-tab.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, provideRouter, Router, UrlSegment } from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { mockDraftStorageProvider, mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { signal } from '@angular/core';
import { ApprovalStatus, ArticleVersion, Review, ReviewStatus, ShownVersion } from '@drevo-web/shared';
import { BannerComponent } from '@drevo-web/ui/banner';
import { createMockUser } from '@drevo-web/shared/testing';
import { BehaviorSubject, of, throwError, NEVER } from 'rxjs';

const mockVersion: ShownVersion = {
    articleId: 100,
    versionId: 789,
    title: 'Versioned Article',
    content: '<p>Version content</p>',
    markup: 'Version content',
    author: 'Version Author',
    date: new Date('2024-03-20T12:00:00Z'),
    redirect: false,
    approved: 0,
    info: 'Updated intro',
    comment: '',
    topics: [],
};

/**
 * The tab reads its id off `route.snapshot` and re-reads it on every `route.url`
 * emission, so a stub has to carry both, built from the same segments.
 */
function routeStub(
    params: Record<string, string>,
    segments: UrlSegment[] = Object.values(params).map(value => new UrlSegment(value, {})),
) {
    return { url: of(segments), snapshot: createRouteSnapshot(params, segments) };
}

describe('PageVersionTabComponent', () => {
    let spectator: Spectator<PageVersionTabComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let urlSubject: BehaviorSubject<UrlSegment[]>;
    let routeMock: { url: unknown; snapshot: ReturnType<typeof createRouteSnapshot> };

    const reviewBlockStubs = createReviewBlockStubs();

    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            {
                provide: ArticleService,
                useValue: { getVersionShow: jest.fn() },
            },
            {
                provide: PageContext,
                useValue: { kind: 'articles', articleId: signal(100) },
            },
            ...reviewBlockStubs.providers,
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        reviewBlockStubs.user$.next(undefined);
        reviewBlockStubs.getReviews.mockReturnValue(of<readonly Review[]>([]));
        urlSubject = new BehaviorSubject([new UrlSegment('version', {}), new UrlSegment('789', {})]);
        routeMock = {
            url: urlSubject.asObservable(),
            snapshot: createRouteSnapshot({ versionId: '789' }),
        };
        spectator = createComponent({
            providers: [{ provide: ActivatedRoute, useValue: routeMock }],
        });
        articleService = spectator.inject(ArticleService);
        articleService.getVersionShow.mockReturnValue(of(mockVersion));
    });

    it('should create', () => {
        spectator.detectChanges();
        expect(spectator.component).toBeTruthy();
    });

    it('should load version on init', () => {
        spectator.detectChanges();

        expect(articleService.getVersionShow).toHaveBeenCalledWith(789, 'articles');
        expect(spectator.component.version()).toEqual(mockVersion);
    });

    it('should show version banner', () => {
        spectator.detectChanges();

        expect(spectator.query('[data-testid="version-banner"]')).toBeTruthy();
    });

    it('should render the review block when reviews exist', () => {
        reviewBlockStubs.getReviews.mockReturnValue(
            of<readonly Review[]>([
                { reviewer: 'Some Reviewer', status: ReviewStatus.Suggest, comment: 'Fix', updatedAt: new Date() },
            ]),
        );
        reviewBlockStubs.user$.next(createMockUser({ isReviewer: false }));
        spectator.detectChanges();

        expect(spectator.query('[data-testid="review-block"]')).toBeTruthy();
        expect(reviewBlockStubs.getReviews).toHaveBeenCalledWith('article', 789);
    });

    it('should display author and info in banner', () => {
        spectator.detectChanges();

        const banner = spectator.query('[data-testid="version-banner"]');
        expect(banner?.textContent).toContain('Version Author');
        expect(banner?.textContent).toContain('Updated intro');
    });

    it('should offer the version author profile from the name', () => {
        spectator.detectChanges();

        const link = spectator.query(UserLinkComponent, { parentSelector: '[data-testid="version-banner"]' });
        expect(link?.name()).toBe('Version Author');
    });

    it('should show link to current article version', () => {
        spectator.detectChanges();

        const link = spectator.query('[data-testid="version-banner"] a') as HTMLAnchorElement;
        expect(link).toBeTruthy();
        expect(link.textContent).toContain('Перейти к текущей версии статьи');
        expect(link.getAttribute('href')).toBe('/articles/100');
    });

    it('should show spinner while loading', () => {
        articleService.getVersionShow.mockReturnValue(NEVER);
        spectator.detectChanges();

        expect(spectator.query('ui-spinner')).toBeTruthy();
    });

    it('should show 404 error', () => {
        const error = new HttpErrorResponse({ status: 404 });
        articleService.getVersionShow.mockReturnValue(throwError(() => error));
        spectator.detectChanges();

        expect(spectator.component.error()).toBe('Версия не найдена');
    });

    it('should show generic error', () => {
        const error = new HttpErrorResponse({ status: 500 });
        articleService.getVersionShow.mockReturnValue(throwError(() => error));
        spectator.detectChanges();

        expect(spectator.component.error()).toBe('Ошибка загрузки версии');
    });

    it('should log the error itself, so a request without an answer is told from a server error', () => {
        const error = new HttpErrorResponse({ status: 0 });
        articleService.getVersionShow.mockReturnValue(throwError(() => error));
        const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;
        spectator.detectChanges();

        expect(logger.mockLogger.error).toHaveBeenCalledWith('Failed to load version', { versionId: 789, error });
    });

    it('rejects a matrix address reached by an in-app navigation', () => {
        // `/articles/100/version/456;versionId=789` — the matrix value wins over
        // the positional one, so the merged params are unchanged and paramMap
        // never emits. Only the url does, and the tab must notice.
        spectator.detectChanges();
        expect(articleService.getVersionShow).toHaveBeenCalledWith(789, 'articles');
        const shadowed = [new UrlSegment('version', {}), new UrlSegment('456', { versionId: '789' })];

        routeMock.snapshot = createRouteSnapshot({ versionId: '789' }, shadowed);
        urlSubject.next(shadowed);
        spectator.detectChanges();

        expect(spectator.component.error()).toBe('Неверный ID версии');
        expect(spectator.component.version()).toBeUndefined();
        expect(articleService.getVersionShow).toHaveBeenCalledTimes(1);
    });
});

describe('PageVersionTabComponent beside the current version', () => {
    const reviewBlockStubs = createReviewBlockStubs();
    const articleService = { getVersionShow: jest.fn() };
    const current = signal<ArticleVersion | undefined>(undefined);
    const WARNING = '[data-testid="version-outdated"]';

    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            { provide: ArticleService, useValue: articleService },
            { provide: PageContext, useValue: { kind: 'articles', articleId: signal(100), article: current } },
            { provide: ActivatedRoute, useValue: routeStub({ versionId: '789' }) },
            ...reviewBlockStubs.providers,
        ],
    });

    const open = (
        approved: ApprovalStatus,
        currentVersion: Pick<ArticleVersion, 'versionId' | 'approved'> | undefined,
    ): Spectator<PageVersionTabComponent> => {
        reviewBlockStubs.getReviews.mockReturnValue(of<readonly Review[]>([]));
        articleService.getVersionShow.mockReturnValue(of({ ...mockVersion, approved }));
        current.set(currentVersion && { ...mockVersion, ...currentVersion });
        return createComponent();
    };

    it('warns, inside the banner, that a newer version is approved', () => {
        const spectator = open(ApprovalStatus.Approved, { versionId: 800, approved: ApprovalStatus.Approved });

        const banner = spectator.query('[data-testid="version-banner"]');
        expect(banner?.querySelector(WARNING)?.textContent).toContain('Внимание, эта версия текста устарела!');
        expect(spectator.query(BannerComponent)?.tone()).toBe('warning');
    });

    it.each([
        ['the version is the current one', ApprovalStatus.Approved, { versionId: 789, approved: 1 }],
        ['the version is newer than the approved one', ApprovalStatus.Approved, { versionId: 700, approved: 1 }],
        ['the version waits for a moderator', ApprovalStatus.Pending, { versionId: 800, approved: 1 }],
        ['the version is rejected', ApprovalStatus.Rejected, { versionId: 800, approved: 1 }],
        ['the version is cancelled', ApprovalStatus.Cancelled, { versionId: 800, approved: 1 }],
        ['the page has no approved version', ApprovalStatus.Approved, { versionId: 800, approved: 0 }],
        ['the page has not loaded', ApprovalStatus.Approved, undefined],
    ] as const)('does not call the version outdated when %s', (_case, approved, currentVersion) => {
        const spectator = open(approved, currentVersion);

        expect(spectator.query('[data-testid="version-banner"]')).toBeTruthy();
        expect(spectator.query(WARNING)).toBeNull();
        expect(spectator.query(BannerComponent)?.tone()).toBe('neutral');
    });
});

describe('PageVersionTabComponent with mismatched article', () => {
    let spectator: Spectator<PageVersionTabComponent>;
    let router: Router;

    const mismatchedVersion: ShownVersion = {
        ...mockVersion,
        articleId: 200,
    };

    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            {
                provide: ArticleService,
                useValue: {
                    getVersionShow: jest.fn().mockReturnValue(of(mismatchedVersion)),
                },
            },
            {
                provide: PageContext,
                useValue: { kind: 'articles', articleId: signal(100) },
            },
            {
                provide: ActivatedRoute,
                useValue: routeStub({ versionId: '789' }),
            },
        ],
        detectChanges: false,
    });

    it('should redirect to correct article URL when version belongs to different article', () => {
        spectator = createComponent();
        router = spectator.inject(Router);
        jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
        spectator.detectChanges();

        expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/200/version/789', { replaceUrl: true });
        expect(spectator.component.version()).toBeUndefined();
    });
});

describe('PageVersionTabComponent with invalid ID', () => {
    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            {
                provide: ArticleService,
                useValue: { getVersionShow: jest.fn() },
            },
            {
                provide: PageContext,
                useValue: { kind: 'articles', articleId: signal(100) },
            },
            {
                provide: ActivatedRoute,
                useValue: routeStub({ versionId: 'invalid' }),
            },
        ],
    });

    it('should show error for invalid version ID', () => {
        const spectator = createComponent();

        expect(spectator.component.error()).toBe('Неверный ID версии');
    });
});

describe('PageVersionTabComponent with a malformed ID', () => {
    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            {
                provide: PageContext,
                useValue: { kind: 'articles', articleId: signal(100) },
            },
        ],
    });

    it.each([
        // parseInt() read a prefix and dropped the rest, so the first two once
        // loaded version 42 under an address the route never names. The hex form
        // was already rejected here, by parseInt('0x2a', 10) answering 0.
        ['trailing garbage', '42abc'],
        ['padded with a leading zero', '042'],
        ['hexadecimal', '0x2a'],
    ])('shows the error for a version ID %s, without asking the API', (_case, versionId) => {
        const articleService = { getVersionShow: jest.fn() };
        const spectator = createComponent({
            providers: [
                { provide: ArticleService, useValue: articleService },
                {
                    provide: ActivatedRoute,
                    useValue: routeStub({ versionId }),
                },
            ],
        });

        expect(spectator.component.error()).toBe('Неверный ID версии');
        expect(articleService.getVersionShow).not.toHaveBeenCalled();
    });

    it('shows the error when a segment carries matrix params, without asking the API', () => {
        // Angular merges `;versionId=789` over the positional `1`, so the
        // paramMap reads 789 under an address the route pattern never named.
        const articleService = { getVersionShow: jest.fn() };
        const spectator = createComponent({
            providers: [
                { provide: ArticleService, useValue: articleService },
                {
                    provide: ActivatedRoute,
                    useValue: routeStub({ versionId: '789' }, [new UrlSegment('1', { versionId: '789' })]),
                },
            ],
        });

        expect(spectator.component.error()).toBe('Неверный ID версии');
        expect(articleService.getVersionShow).not.toHaveBeenCalled();
    });
});

describe('PageVersionTabComponent on a news item', () => {
    const reviewBlockStubs = createReviewBlockStubs();
    const articleService = { getVersionShow: jest.fn() };

    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            { provide: ArticleService, useValue: articleService },
            { provide: PageContext, useValue: { kind: 'news', articleId: signal(100) } },
            { provide: ActivatedRoute, useValue: routeStub({ versionId: '789' }) },
            ...reviewBlockStubs.providers,
        ],
    });

    let spectator: Spectator<PageVersionTabComponent>;

    beforeEach(() => {
        jest.clearAllMocks();
        reviewBlockStubs.user$.next(createMockUser({ isReviewer: false }));
        reviewBlockStubs.getReviews.mockReturnValue(of<readonly Review[]>([]));
        articleService.getVersionShow.mockReturnValue(of(mockVersion));
        spectator = createComponent();
    });

    it('reads the version through the news endpoints', () => {
        expect(articleService.getVersionShow).toHaveBeenCalledWith(789, 'news');
    });

    it('names the version as one of a news item and links back to the news item', () => {
        const banner = spectator.query('[data-testid="version-banner"]');
        const link = spectator.query<HTMLAnchorElement>('[data-testid="version-banner"] a');

        expect(banner?.textContent).toContain('Версия новости от');
        expect(link?.textContent).toContain('Перейти к текущей версии новости');
        expect(link?.getAttribute('href')).toBe('/news/100');
    });

    it('reads the reviews of the news version', () => {
        expect(reviewBlockStubs.getReviews).toHaveBeenCalledWith('news', 789);
    });

    it('offers editing and moderating the version as one of a news item', () => {
        const actions = spectator.query(PageSidebarActionsComponent);

        expect(actions?.kind()).toBe('news');
        expect(actions?.editUrl()).toBe('/news/100/version/789/edit');
    });
});

describe('PageVersionTabComponent with the remarks on an edit', () => {
    const reviewBlockStubs = createReviewBlockStubs();
    const isOn = signal(false);
    const remarkService = { getList: jest.fn() };

    const createComponent = createComponentFactory({
        component: PageVersionTabComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            { provide: ArticleService, useValue: { getVersionShow: () => of(mockVersion) } },
            { provide: PageContext, useValue: { kind: 'news', articleId: signal(100), article: signal(undefined) } },
            { provide: ActivatedRoute, useValue: routeStub({ versionId: '789' }) },
            { provide: RemarksFlagService, useValue: { isOn } },
            { provide: RemarkService, useValue: remarkService },
            mockDraftStorageProvider(),
            ...reviewBlockStubs.providers,
        ],
    });

    const open = async (): Promise<Spectator<PageVersionTabComponent>> => {
        remarkService.getList.mockReturnValue(NEVER);
        const spectator = createComponent();
        await new Promise(resolve => setTimeout(resolve));
        spectator.detectChanges();
        return spectator;
    };

    beforeEach(() => jest.clearAllMocks());

    it('asks for nothing and shows nothing while they are off', async () => {
        isOn.set(false);

        const spectator = await open();

        expect(spectator.query(PageRemarksComponent)).toBeNull();
        expect(remarkService.getList).not.toHaveBeenCalled();
    });

    it('shows them beside the version once they are on', async () => {
        isOn.set(true);

        const spectator = await open();

        const remarks = spectator.query(PageRemarksComponent);
        expect(remarks?.markup()).toBe('Version content');
        expect(remarks?.text().textContent).toContain('Version content');
        expect(remarkService.getList).toHaveBeenCalledWith('news', 789);
    });
});
