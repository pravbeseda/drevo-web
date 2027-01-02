import { ComparedVersions, DiffPageDataService } from '../../services/diff-page-data.service';
import { createReviewBlockStubs } from '../../../../shared/components/review-block/review-block.testing';
import { LoggerService, StorageService } from '@drevo-web/core';
import { mockDraftStorageProvider, mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { ApprovalStatus, PageKind, RemarkList, Review, ReviewStatus } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';
import { DiffPageComponent } from './diff-page.component';
import { ModerationSidebarActionComponent } from '../../../../shared/components/moderation-sidebar-action/moderation-sidebar-action.component';
import { DiffViewComponent } from '../../../../shared/components/diff-view/diff-view.component';
import { ComparisonRemarksComponent } from '../../../../shared/components/remarks/comparison-remarks/comparison-remarks.component';
import { createRemark, createRemarkList } from '../../../../shared/components/remarks/remarks.testing';
import { RemarkSurface } from '../../../../shared/components/remarks/remark-text/remark-surface';
import { RemarksComponent } from '../../../../shared/components/remarks/remarks.component';
import { RemarkService } from '../../../../services/remarks/remark.service';
import { RemarksFlagService } from '../../../../services/remarks/remarks-flag.service';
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

describe('DiffPageComponent with the remarks on an edit', () => {
    const isOn = signal(false);
    const remarkService = { getList: jest.fn() };

    const createComponent = createComponentFactory({
        component: DiffPageComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockProvider(StorageService),
            ...reviewBlockStubs.providers,
            { provide: RemarksFlagService, useValue: { isOn } },
            { provide: RemarkService, useValue: remarkService },
            mockDraftStorageProvider(),
        ],
    });

    const open = async (
        list$: Observable<RemarkList> = NEVER,
        data = createMockDataService(mockVersionPairs, undefined, 'news'),
    ): Promise<Spectator<DiffPageComponent>> => {
        remarkService.getList.mockReturnValue(list$);
        const spectator = createComponent({ providers: [{ provide: DiffPageDataService, useValue: data }] });
        // The code of the remarks comes by a dynamic import, and the editor is made by an effect.
        await new Promise(resolve => setTimeout(resolve, 50));
        spectator.detectChanges();
        return spectator;
    };

    beforeEach(() => jest.clearAllMocks());

    it('should ask for nothing and show nothing while they are off', async () => {
        isOn.set(false);

        const spectator = await open();

        expect(spectator.query(ComparisonRemarksComponent)).toBeNull();
        expect(spectator.element).not.toHaveClass('with-remarks');
        expect(remarkService.getList).not.toHaveBeenCalled();
    });

    it('should show those of the newer version once they are on', async () => {
        isOn.set(true);

        const spectator = await open();

        expect(remarkService.getList).toHaveBeenCalledWith('news', 200);
        expect(spectator.element).toHaveClass('with-remarks');
        expect(spectator.query(ComparisonRemarksComponent)?.texts()).toEqual({
            older: { versionId: 199, text: 'old content' },
            newer: { versionId: 200, text: 'new content' },
        });
    });

    it('should keep the list as the reader goes from one view to the other', async () => {
        isOn.set(true);
        const spectator = await open();

        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();

        expect(spectator.query(ComparisonRemarksComponent)?.view()).toBe(spectator.query(DiffViewComponent));
        expect(remarkService.getList).toHaveBeenCalledTimes(1);
    });

    it('should mark the words of a remark in each view the reader goes to', async () => {
        isOn.set(true);
        const quote = { text: 'content', place: { versionId: 200, from: 4, to: 11 } };
        const remarks = [createRemark({ versionId: 200, quote })];
        const spectator = await open(of(createRemarkList({ remarks })));
        expect(spectator.query('[data-testid="diff-cm"] [data-testid="remark-mark"]')).toHaveExactText('content');

        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        expect(spectator.query('[data-testid="diff-js"] [data-testid="remark-mark"]')).toHaveExactText('content');

        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        expect(spectator.query('[data-testid="diff-cm"] [data-testid="remark-mark"]')).toHaveExactText('content');
    });

    it('should mark what is left of removed words by the changes of the view on the screen', async () => {
        isOn.set(true);
        const older = 'Храм построен в 1850 году у реки.';
        const from = older.indexOf('в 1850');
        const quote = { text: 'в 1850 году', place: { versionId: 199, from, to: from + 11 } };
        const pairs: ComparedVersions = {
            current: { ...mockVersionPairs.current, content: older.replace('1850', '1852') },
            previous: { ...mockVersionPairs.previous, content: older },
        };
        const spectator = await open(
            of(createRemarkList({ remarks: [createRemark({ versionId: 199, quote })] })),
            createMockDataService(pairs),
        );
        const marked = (): readonly (string | null)[] =>
            spectator.queryAll('[data-testid="remark-mark"]').map(mark => mark.textContent);
        expect(marked()).toEqual(['в 185', '0', ' году']);

        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        expect(marked()).toEqual(['в ', '1850', ' году']);

        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        expect(marked()).toEqual(['в 185', '0', ' году']);
    });

    it('should mark the words anew when the other engine pairs them with another place', async () => {
        isOn.set(true);
        const quote = { text: 'реки кот', place: { versionId: 199, from: 4, to: 12 } };
        const pairs: ComparedVersions = {
            current: { ...mockVersionPairs.current, content: 'кот кот кот сад реки у у кот' },
            previous: { ...mockVersionPairs.previous, content: 'кот реки кот кот кот сад дом дом там' },
        };
        const spectator = await open(
            of(createRemarkList({ remarks: [createRemark({ versionId: 199, quote })] })),
            createMockDataService(pairs),
        );
        spectator.component.toggleDiffType();
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        const surface = (): RemarkSurface | undefined => spectator.query(RemarksComponent)?.surface();
        const markedInNewer = (): readonly number[] =>
            spectator
                .queryAll('[data-testid="remark-mark"]')
                .filter(mark => !mark.closest('.diff-delete'))
                .map(mark => {
                    const before = document.createRange();
                    before.setStart(spectator.query('[data-testid="diff-js"] pre')!, 0);
                    before.setEndBefore(mark);
                    const fragment = before.cloneContents();
                    fragment.querySelectorAll('.diff-delete').forEach(removed => removed.remove());
                    return fragment.textContent.length;
                });
        const expected = (): readonly number[] =>
            surface()
                ?.find(quote)
                ?.unchanged?.map(({ fromB }) => fromB) ?? [];
        const before = markedInNewer();
        expect(before).toEqual(expected());

        spectator.query(DiffViewComponent)?.toggleEngine();
        spectator.detectChanges();
        await spectator.fixture.whenStable();

        expect(expected()).not.toEqual(before);
        expect(markedInNewer()).toEqual(expected());
    });
});
