import { ComparedVersions, DiffPageDataService } from '../../services/diff-page-data.service';
import { createReviewBlockStubs } from '../../../../shared/components/review-block/review-block.testing';
import { LoggerService, StorageService } from '@drevo-web/core';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { ApprovalStatus, PageKind, Review, ReviewStatus } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DiffPageComponent } from './diff-page.component';
import { ModerationSidebarActionComponent } from '../../../../shared/components/moderation-sidebar-action/moderation-sidebar-action.component';
import { VersionPairComponent } from '../../../../shared/components/version-pair/version-pair.component';

const mockVersionPairs: ComparedVersions = {
    current: {
        articleId: 1,
        versionId: 200,
        content: 'new content',
        author: 'Author A',
        date: new Date('2025-01-15T14:30:00'),
        title: 'Test Article',
        info: 'Updated text',
        approved: 1,
        comment: '',
    },
    previous: {
        articleId: 1,
        versionId: 199,
        content: 'old content',
        author: 'Author B',
        date: new Date('2025-01-14T10:00:00'),
        title: 'Test Article',
        info: '',
        approved: 1,
        comment: '',
    },
};

function createMockDataService(
    pairs?: ComparedVersions,
    error?: string,
    kind: PageKind = 'articles',
): Partial<DiffPageDataService> {
    return {
        kind: signal(kind).asReadonly(),
        isLoading: signal(false).asReadonly(),
        error: signal(error).asReadonly(),
        versionPairs: signal(pairs).asReadonly(),
        updateCurrentApproval: jest.fn(),
    };
}

// Stubs for the embedded app-review-block (it injects these at construction).
const reviewBlockStubs = createReviewBlockStubs();

describe('DiffPageComponent', () => {
    describe('diff type preferences', () => {
        let spectator: Spectator<DiffPageComponent>;
        let storageService: jest.Mocked<StorageService>;

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                ...reviewBlockStubs.providers,
                {
                    provide: DiffPageDataService,
                    useValue: createMockDataService(),
                },
            ],
            detectChanges: false,
        });

        beforeEach(() => {
            spectator = createComponent();
            storageService = spectator.inject(StorageService);
        });

        it('should create', () => {
            spectator.detectChanges();
            expect(spectator.component).toBeTruthy();
        });

        it('should default to cm when no stored preference', () => {
            storageService.getString.mockReturnValue(undefined);
            spectator.detectChanges();
            expect(spectator.component.diffType()).toBe('cm');
        });

        it('should read stored preference on init', () => {
            storageService.getString.mockReturnValue('jsdiff');
            const s = createComponent();
            s.detectChanges();
            expect(s.component.diffType()).toBe('jsdiff');
        });

        it('should fallback to cm for invalid stored value', () => {
            storageService.getString.mockReturnValue('invalid');
            const s = createComponent();
            s.detectChanges();
            expect(s.component.diffType()).toBe('cm');
        });

        it('should toggle from cm to jsdiff', () => {
            spectator.detectChanges();
            spectator.component.toggleDiffType();
            expect(spectator.component.diffType()).toBe('jsdiff');
        });

        it('should toggle from jsdiff back to cm', () => {
            spectator.detectChanges();
            spectator.component.toggleDiffType();
            spectator.component.toggleDiffType();
            expect(spectator.component.diffType()).toBe('cm');
        });

        it('should save preference to storage on toggle', () => {
            spectator.detectChanges();
            spectator.component.toggleDiffType();
            expect(storageService.setString).toHaveBeenCalledWith('diff-view-type', 'jsdiff');
        });

        it('should log diff type change', () => {
            spectator.detectChanges();
            spectator.component.toggleDiffType();
            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.info).toHaveBeenCalledWith('Diff view type changed', { type: 'jsdiff' });
        });
    });

    describe('version info display', () => {
        let spectator: Spectator<DiffPageComponent>;

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                ...reviewBlockStubs.providers,
                provideRouter([]),
                {
                    provide: DiffPageDataService,
                    useValue: createMockDataService(mockVersionPairs),
                },
            ],
        });

        beforeEach(() => {
            spectator = createComponent();
        });

        it('should show the compared versions as a pair', () => {
            const pair = spectator.query(VersionPairComponent);

            expect(pair?.previous()).toBe(mockVersionPairs.previous);
            expect(pair?.current()).toBe(mockVersionPairs.current);
            expect(pair?.newTab()).toBe(false);
        });

        it('should display version comment when present', () => {
            const comment = spectator.query('.diff-page-meta-comment');
            expect(comment).toBeTruthy();
            expect(comment?.textContent?.trim()).toBe('Updated text');
        });

        it('should not show error section', () => {
            expect(spectator.query('.diff-page-error')).toBeFalsy();
        });
    });

    describe('version comment hidden when empty', () => {
        const pairsNoComment: ComparedVersions = {
            ...mockVersionPairs,
            current: { ...mockVersionPairs.current, info: '' },
        };

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                ...reviewBlockStubs.providers,
                provideRouter([]),
                {
                    provide: DiffPageDataService,
                    useValue: createMockDataService(pairsNoComment),
                },
            ],
        });

        it('should hide version comment when empty', () => {
            const spectator = createComponent();
            expect(spectator.query('.diff-page-meta-comment')).toBeFalsy();
        });
    });

    describe('moderation enabled logic', () => {
        let spectator: Spectator<DiffPageComponent>;

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                provideRouter([]),
                ...reviewBlockStubs.providers,
            ],
            detectChanges: false,
        });

        it('should enable moderation when previous version is approved', () => {
            spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService(mockVersionPairs) }],
            });
            spectator.detectChanges();
            expect(spectator.component.isModerationEnabled()).toBe(true);
        });

        it('should disable moderation when previous version is not approved', () => {
            const pairs: ComparedVersions = {
                ...mockVersionPairs,
                previous: { ...mockVersionPairs.previous, approved: ApprovalStatus.Pending },
            };
            spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService(pairs) }],
            });
            spectator.detectChanges();
            expect(spectator.component.isModerationEnabled()).toBe(false);
        });

        it('should disable moderation when no pairs', () => {
            spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService() }],
            });
            spectator.detectChanges();
            expect(spectator.component.isModerationEnabled()).toBe(false);
        });
    });

    describe('onModerated', () => {
        let spectator: Spectator<DiffPageComponent>;
        let dataService: Partial<DiffPageDataService>;

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                provideRouter([]),
                ...reviewBlockStubs.providers,
            ],
            detectChanges: false,
        });

        it('should update approval data', () => {
            dataService = createMockDataService(mockVersionPairs);
            spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: dataService }],
            });
            spectator.detectChanges();

            spectator.component.onModerated({
                versionId: 200,
                articleId: 1,
                approved: ApprovalStatus.Rejected,
                comment: 'Needs revision',
            });

            expect(dataService.updateCurrentApproval).toHaveBeenCalledWith(ApprovalStatus.Rejected, 'Needs revision');
        });
    });

    describe('error display', () => {
        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                ...reviewBlockStubs.providers,
                {
                    provide: DiffPageDataService,
                    useValue: createMockDataService(undefined, 'Ошибка загрузки данных'),
                },
            ],
        });

        it('should show error message when error is set', () => {
            const spectator = createComponent();

            const errorEl = spectator.query('.diff-page-error p');
            expect(errorEl).toBeTruthy();
            expect(errorEl?.textContent?.trim()).toBe('Ошибка загрузки данных');
        });
    });

    describe('validationResult', () => {
        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                provideRouter([]),
                ...reviewBlockStubs.providers,
            ],
            detectChanges: false,
        });

        it('should return zero counts for clean content', () => {
            const spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService(mockVersionPairs) }],
            });
            spectator.detectChanges();

            expect(spectator.component.validationResult()).toEqual({ errors: 0, warnings: 0 });
        });

        it('should count warnings for heading issues', () => {
            const pairs: ComparedVersions = {
                ...mockVersionPairs,
                current: { ...mockVersionPairs.current, content: '== ((ссылка)) ==' },
            };
            const spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService(pairs) }],
            });
            spectator.detectChanges();

            expect(spectator.component.validationResult().warnings).toBeGreaterThan(0);
            expect(spectator.component.validationResult().errors).toBe(0);
        });

        it('should count warnings for bracket issues', () => {
            const pairs: ComparedVersions = {
                ...mockVersionPairs,
                current: { ...mockVersionPairs.current, content: 'текст (без закрытия' },
            };
            const spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService(pairs) }],
            });
            spectator.detectChanges();

            expect(spectator.component.validationResult().warnings).toBeGreaterThan(0);
        });

        it('should return zero counts when no pairs', () => {
            const spectator = createComponent({
                providers: [{ provide: DiffPageDataService, useValue: createMockDataService() }],
            });
            spectator.detectChanges();

            expect(spectator.component.validationResult()).toEqual({ errors: 0, warnings: 0 });
        });
    });

    describe('review block', () => {
        const reviewStubs = createReviewBlockStubs();

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                provideRouter([]),
                { provide: DiffPageDataService, useValue: createMockDataService(mockVersionPairs) },
                ...reviewStubs.providers,
            ],
            detectChanges: false,
        });

        it('renders the review block bound to the current version', () => {
            reviewStubs.user$.next(createMockUser({ name: 'Author A', isReviewer: false }));
            reviewStubs.getReviews.mockReturnValue(
                of<readonly Review[]>([
                    { reviewer: 'R', status: ReviewStatus.Suggest, comment: 'Fix', updatedAt: new Date() },
                ]),
            );
            const spectator = createComponent();
            spectator.detectChanges();

            expect(spectator.query('[data-testid="review-block"]')).toBeTruthy();
            expect(reviewStubs.getReviews).toHaveBeenCalledWith('article', 200);
        });
    });

    describe('news versions', () => {
        const reviewStubs = createReviewBlockStubs();

        const createComponent = createComponentFactory({
            component: DiffPageComponent,
            providers: [
                mockLoggerProvider(),
                mockProvider(StorageService),
                provideRouter([]),
                { provide: DiffPageDataService, useValue: createMockDataService(mockVersionPairs, undefined, 'news') },
                ...reviewStubs.providers,
            ],
            detectChanges: false,
        });

        it('links both versions under the news item', () => {
            const spectator = createComponent();
            spectator.detectChanges();

            const links = spectator.queryAll<HTMLAnchorElement>('[data-testid="diff-meta"] a').map(a => a.pathname);
            expect(links).toEqual(['/news/1/version/199', '/news/1/version/200']);
        });

        it('reads the reviews of the news version', () => {
            reviewStubs.user$.next(createMockUser({ name: 'Author A', isReviewer: false }));
            reviewStubs.getReviews.mockReturnValue(of<readonly Review[]>([]));
            const spectator = createComponent();
            spectator.detectChanges();

            expect(reviewStubs.getReviews).toHaveBeenCalledWith('news', 200);
        });

        it('moderates news versions as news', () => {
            const spectator = createComponent();
            spectator.detectChanges();

            expect(spectator.query(ModerationSidebarActionComponent)?.kind()).toBe('news');
        });
    });
});
