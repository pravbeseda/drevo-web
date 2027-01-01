import { ArticleHistoryService, buildDisplayItems } from './article-history.service';
import { ArticleService } from '../../../services/articles/article.service';
import { AuthService } from '../../../services/auth/auth.service';
import { InworkService } from '../../../services/inwork/inwork.service';
import { ReviewService, ReviewsChange } from '../../../services/reviews/review.service';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { UserProfileService } from '../../../services/users/user-profile.service';
import { LoggerService, NotificationService, SKIP_ERROR_FOR_STATUSES, StorageService } from '@drevo-web/core';
import {
    ApprovalStatus,
    ArticleHistoryItem,
    ArticleHistoryParams,
    ArticleHistoryResponse,
    InworkItem,
    ModerationResult,
    ReviewStatus,
    ReviewSummary,
    User,
    UserProfile,
} from '@drevo-web/shared';
import { createMockUser, expectObjectLike } from '@drevo-web/shared/testing';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { BehaviorSubject, NEVER, Observable, of, Subject, throwError } from 'rxjs';

const mockUser = createMockUser({
    id: 1,
    login: 'testuser',
    name: 'Test User',
    email: 'test@example.com',
    role: 'user',
    permissions: { canEdit: true, canModerate: false, canAdmin: false },
});

function createMockHistoryItem(overrides: Partial<ArticleHistoryItem> = {}): ArticleHistoryItem {
    return {
        versionId: 1,
        articleId: 100,
        title: 'Test Article',
        author: 'Test Author',
        date: new Date('2025-01-15T14:30:00'),
        approved: 1,
        isNew: false,
        info: '',
        comment: '',
        ...overrides,
    };
}

function createMockInworkItem(overrides: Partial<InworkItem> = {}): InworkItem {
    return {
        id: 1,
        module: 'articles',
        title: 'Test Article',
        author: 'Test User',
        lastTime: '2025-01-15T12:00:00',
        age: 120,
        ...overrides,
    };
}

function createMockResponse(items: readonly ArticleHistoryItem[] = [], total = 0): ArticleHistoryResponse {
    return {
        items,
        total,
        page: 1,
        pageSize: 25,
        totalPages: Math.ceil(total / 25),
    };
}

describe('buildDisplayItems', () => {
    const referenceDate = new Date('2025-01-16T12:00:00');

    it('should return empty array for empty items', () => {
        expect(buildDisplayItems([], referenceDate)).toEqual([]);
    });

    it('should insert date headers between groups', () => {
        const items = [
            createMockHistoryItem({
                versionId: 1,
                date: new Date('2025-01-15T14:30:00'),
            }),
            createMockHistoryItem({
                versionId: 2,
                date: new Date('2025-01-15T10:00:00'),
            }),
            createMockHistoryItem({
                versionId: 3,
                date: new Date('2025-01-14T09:00:00'),
            }),
        ];

        const result = buildDisplayItems(items, referenceDate);

        expect(result.length).toBe(5);
        expect(result[0].type).toBe('header');
        expect(result[1].type).toBe('version');
        expect(result[2].type).toBe('version');
        expect(result[3].type).toBe('header');
        expect(result[4].type).toBe('version');
    });

    it('should not add duplicate headers for same date', () => {
        const items = [
            createMockHistoryItem({
                versionId: 1,
                date: new Date('2025-01-15T14:30:00'),
            }),
            createMockHistoryItem({
                versionId: 2,
                date: new Date('2025-01-15T10:00:00'),
            }),
        ];

        const result = buildDisplayItems(items, referenceDate);
        const headers = result.filter(i => i.type === 'header');

        expect(headers.length).toBe(1);
    });
});

describe('ArticleHistoryService', () => {
    let spectator: SpectatorService<ArticleHistoryService>;
    let articleService: jest.Mocked<ArticleService>;
    let inworkService: jest.Mocked<InworkService>;
    let storageService: jest.Mocked<StorageService>;
    let reviewService: jest.Mocked<ReviewService>;
    let userProfileService: jest.Mocked<UserProfileService>;
    let userSubject: BehaviorSubject<User | undefined>;
    const reviewsChangedSubject = new Subject<ReviewsChange>();

    const createService = createServiceFactory({
        service: ArticleHistoryService,
        mocks: [ArticleService, InworkService, NotificationService, StorageService, UserProfileService],
        providers: [
            mockLoggerProvider(),
            mockProvider(ReviewService, { reviewsChanged$: reviewsChangedSubject }),
            {
                provide: AuthService,
                useFactory: () => {
                    userSubject = new BehaviorSubject<User | undefined>(mockUser);
                    return {
                        user$: userSubject.asObservable(),
                        get currentUser() {
                            return userSubject.value;
                        },
                        isAuthenticated$: of(true),
                        isLoading$: of(false),
                    };
                },
            },
        ],
    });

    beforeEach(() => {
        spectator = createService();
        articleService = spectator.inject(ArticleService);
        inworkService = spectator.inject(InworkService);
        storageService = spectator.inject(StorageService);
        reviewService = spectator.inject(ReviewService);
        userProfileService = spectator.inject(UserProfileService);
        inworkService.getInworkList.mockReturnValue(of([]));
        inworkService.clearEditing.mockReturnValue(of(undefined));
        reviewService.getSummary.mockReturnValue(of([]));
    });

    it('should create', () => {
        expect(spectator.service).toBeTruthy();
    });

    describe('init() without articleId (global history mode)', () => {
        it('should load history on init', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                },
                'articles',
            );
        });

        it('should set isLoading while loading', () => {
            articleService.getArticlesHistory.mockReturnValue(NEVER);
            spectator.service.init();
            expect(spectator.service.isLoading()).toBe(true);
        });

        it('should display items after loading', () => {
            const items = [
                createMockHistoryItem({ versionId: 1, title: 'Article One' }),
                createMockHistoryItem({ versionId: 2, title: 'Article Two' }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 2)));
            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(true);
            expect(spectator.service.isLoading()).toBe(false);
        });

        it('should have empty state when no items', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(false);
        });
    });

    describe('init() with articleId signal (article-scoped mode)', () => {
        it('should load history with articleId', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            const articleId = signal<number | undefined>(100);
            spectator.service.init({ articleId });

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    articleId: 100,
                },
                'articles',
            );
        });

        it('should not load when articleId is undefined', () => {
            const articleId = signal<number | undefined>(undefined);
            spectator.service.init({ articleId });

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
            expect(spectator.service.isLoading()).toBe(false);
        });
    });

    describe('init() for news', () => {
        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse([createMockHistoryItem()], 1)));
        });

        it('should load the news history', () => {
            spectator.service.init({ kind: 'news' });

            expect(spectator.service.kind()).toBe('news');
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ page: 1 }, 'news');
        });

        it('should not list the articles in work, which are articles only', () => {
            spectator.service.init({ kind: 'news' });

            expect(inworkService.getInworkList).not.toHaveBeenCalled();
        });

        it('should read the review summaries of news versions', () => {
            spectator.service.init({ kind: 'news' });

            expect(reviewService.getSummary).toHaveBeenCalledWith('news', [1]);
        });

        it('should default to articles', () => {
            spectator.service.init();

            expect(spectator.service.kind()).toBe('articles');
        });
    });

    describe('date grouping', () => {
        it('should insert date headers between groups', () => {
            const items = [
                createMockHistoryItem({
                    versionId: 1,
                    date: new Date('2025-01-15T14:30:00'),
                }),
                createMockHistoryItem({
                    versionId: 2,
                    date: new Date('2025-01-15T10:00:00'),
                }),
                createMockHistoryItem({
                    versionId: 3,
                    date: new Date('2025-01-14T09:00:00'),
                }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 3)));
            spectator.service.init();

            const displayItems = spectator.service.displayItems();
            expect(displayItems.length).toBe(5);
            expect(displayItems[0].type).toBe('header');
            expect(displayItems[1].type).toBe('version');
            expect(displayItems[2].type).toBe('version');
            expect(displayItems[3].type).toBe('header');
            expect(displayItems[4].type).toBe('version');
        });

        it('should not add duplicate headers for same date', () => {
            const items = [
                createMockHistoryItem({
                    versionId: 1,
                    date: new Date('2025-01-15T14:30:00'),
                }),
                createMockHistoryItem({
                    versionId: 2,
                    date: new Date('2025-01-15T10:00:00'),
                }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 2)));
            spectator.service.init();

            const displayItems = spectator.service.displayItems();
            const headers = displayItems.filter(i => i.type === 'header');
            expect(headers.length).toBe(1);
        });
    });

    describe('display items', () => {
        it('should include approval status in version items', () => {
            const items = [
                createMockHistoryItem({
                    versionId: 1,
                    approved: 1,
                    date: new Date('2025-01-15T14:00:00'),
                }),
                createMockHistoryItem({
                    versionId: 2,
                    approved: -1,
                    date: new Date('2025-01-15T13:00:00'),
                }),
                createMockHistoryItem({
                    versionId: 3,
                    approved: 0,
                    date: new Date('2025-01-15T12:00:00'),
                }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 3)));
            spectator.service.init();

            const displayItems = spectator.service.displayItems();
            const versionItems = displayItems.filter(i => i.type === 'version');

            expect(versionItems[0]).toMatchObject({
                data: expectObjectLike<ArticleHistoryItem>({ approved: 1 }),
            });
            expect(versionItems[1]).toMatchObject({
                data: expectObjectLike<ArticleHistoryItem>({ approved: -1 }),
            });
            expect(versionItems[2]).toMatchObject({
                data: expectObjectLike<ArticleHistoryItem>({ approved: 0 }),
            });
        });

        it('should include date in version items for pipe formatting', () => {
            const testDate = new Date('2025-01-15T14:30:00');
            const items = [createMockHistoryItem({ versionId: 1, date: testDate })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));
            spectator.service.init();

            const displayItems = spectator.service.displayItems();
            const versionItem = displayItems.find(i => i.type === 'version');

            expect(versionItem).toMatchObject({
                type: 'version',
                data: expectObjectLike<ArticleHistoryItem>({ date: testDate }),
            });
        });

        it('should prepend inwork items before history items', () => {
            inworkService.getInworkList.mockReturnValue(
                of([
                    createMockInworkItem({ id: 1, title: 'Own Article', author: 'Test User' }),
                    createMockInworkItem({ id: 2, title: 'Other Article', author: 'Other User' }),
                ]),
            );
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse([createMockHistoryItem()], 1)));

            spectator.service.init();

            const displayItems = spectator.service.displayItems();
            expect(displayItems[0]).toEqual({ type: 'inwork-header' });
            expect(displayItems[1]).toMatchObject({ type: 'inwork-item', isOwn: true });
            expect(displayItems[2]).toMatchObject({ type: 'inwork-item', isOwn: false });
            expect(displayItems[3].type).toBe('header');
        });

        it('should expose inwork version ids for edited articles only', () => {
            inworkService.getInworkList.mockReturnValue(
                of([
                    createMockInworkItem({ id: 10 }),
                    createMockInworkItem({ id: 0 }),
                    createMockInworkItem({ id: 11 }),
                ]),
            );
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.init();

            expect(spectator.service.inworkVersionIds()).toEqual(new Set([10, 11]));
        });
    });

    describe('isAuthenticated', () => {
        it('should be true when user is available', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            expect(spectator.service.isAuthenticated()).toBe(true);
        });

        it('should be false when user is undefined', () => {
            userSubject.next(undefined);
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            expect(spectator.service.isAuthenticated()).toBe(false);
        });
    });

    describe('filters', () => {
        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();
        });

        it('should default to "all" filter', () => {
            expect(spectator.service.activeFilter()).toBe('all');
        });

        it('should reload with approved=0 when unchecked filter selected', () => {
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onFilterChange('unchecked');

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    approved: 0,
                },
                'articles',
            );
        });

        it('should reload with the id of the reader when "my" filter selected', () => {
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onFilterChange('my');

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    authorId: 1,
                },
                'articles',
            );
        });

        it('should not reload when selecting same filter', () => {
            articleService.getArticlesHistory.mockClear();

            spectator.service.onFilterChange('all');

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });

        it('should clear inwork items when selecting non-all filter', () => {
            inworkService.getInworkList.mockReturnValue(of([createMockInworkItem({ id: 10 })]));
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();
            expect(spectator.service.inworkVersionIds()).toEqual(new Set([10]));

            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.onFilterChange('unchecked');

            expect(spectator.service.inworkVersionIds()).toEqual(new Set());
        });

        it('should reload inwork items when switching back to all filter', () => {
            inworkService.getInworkList.mockReturnValue(of([createMockInworkItem({ id: 10 })]));
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.onFilterChange('unchecked');
            expect(spectator.service.inworkVersionIds()).toEqual(new Set());

            inworkService.getInworkList.mockClear();
            inworkService.getInworkList.mockReturnValue(of([createMockInworkItem({ id: 20 })]));
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.onFilterChange('all');

            expect(inworkService.getInworkList).toHaveBeenCalledTimes(1);
            expect(spectator.service.inworkVersionIds()).toEqual(new Set([20]));
        });

        it('should not load when "my" filter selected and user not available', () => {
            userSubject.next(undefined);

            articleService.getArticlesHistory.mockClear();
            spectator.service.onFilterChange('my');

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });

        it.each(['unfinished', 'unmarked', 'outside_dictionaries', 'required'] as const)(
            'should load without extra params for unsupported "%s" filter',
            filter => {
                articleService.getArticlesHistory.mockClear();
                articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

                spectator.service.onFilterChange(filter);

                expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                    {
                        page: 1,
                    },
                    'articles',
                );
            },
        );

        it('should log info for unsupported filter', () => {
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onFilterChange('unfinished');

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.info).toHaveBeenCalledWith('Filter not yet supported by backend', {
                filter: 'unfinished',
            });
        });

        it('should reset items and error state when changing filter', () => {
            articleService.getArticlesHistory.mockReturnValue(throwError(() => new Error('fail')));
            spectator.service.onFilterChange('unchecked');

            expect(spectator.service.hasError()).toBe(true);

            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse([createMockHistoryItem()], 1)));
            spectator.service.onFilterChange('all');

            expect(spectator.service.hasError()).toBe(false);
            expect(spectator.service.activeFilter()).toBe('all');
        });
    });

    describe('filters with articleId', () => {
        it('should include articleId in filter params', () => {
            const articleId = signal<number | undefined>(100);
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init({ articleId });

            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onFilterChange('unchecked');

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    articleId: 100,
                    approved: 0,
                },
                'articles',
            );
        });

        it('should not load inwork list in article-scoped mode', () => {
            const articleId = signal<number | undefined>(100);
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.init({ articleId });

            expect(inworkService.getInworkList).not.toHaveBeenCalled();
        });
    });

    describe('one author', () => {
        const author: UserProfile = {
            id: 501,
            login: 'nikolaya',
            name: 'Николай А.',
            totals: { articleEdits: 0, articleEditsPending: 0, newsEdits: 0, newsEditsPending: 0, forumMessages: 0 },
            activity: [],
        };

        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse([createMockHistoryItem()], 1)));
            userProfileService.getByLogin.mockReturnValue(of(author));
        });

        it('should list the versions of the author it starts with, by the id of their profile', () => {
            spectator.service.init({ author: 'nikolaya' });

            expect(spectator.service.author()).toBe('nikolaya');
            expect(userProfileService.getByLogin).toHaveBeenCalledWith('nikolaya', expect.anything());
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ page: 1, authorId: 501 }, 'articles');
        });

        it('should name the login until the name arrives', () => {
            const profile = new Subject<UserProfile>();
            userProfileService.getByLogin.mockReturnValue(profile);

            spectator.service.init({ author: 'nikolaya' });
            expect(spectator.service.authorName()).toBe('nikolaya');
            expect(spectator.service.isLoading()).toBe(true);

            profile.next(author);
            expect(spectator.service.authorName()).toBe('Николай А.');
            expect(spectator.service.isLoading()).toBe(false);
        });

        it('should keep to the author under the unchecked filter, without asking who they are again', () => {
            spectator.service.init({ author: 'nikolaya' });
            articleService.getArticlesHistory.mockClear();

            spectator.service.onFilterChange('unchecked');

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                { page: 1, authorId: 501, approved: 0 },
                'articles',
            );
            expect(userProfileService.getByLogin).toHaveBeenCalledTimes(1);
        });

        it('should show an empty list for a login nobody has, and no error toast', () => {
            userProfileService.getByLogin.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

            spectator.service.init({ author: 'nobody' });

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
            expect(spectator.service.hasItems()).toBe(false);
            expect(spectator.service.hasError()).toBe(false);
            expect(spectator.service.isLoading()).toBe(false);
            expect(spectator.service.authorName()).toBe('nobody');
            const context = userProfileService.getByLogin.mock.calls[0][1];
            expect(context?.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
        });

        it('should fail the list when the author cannot be looked up', () => {
            userProfileService.getByLogin.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

            spectator.service.init({ author: 'nikolaya' });

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
            expect(spectator.service.hasError()).toBe(true);
            expect(spectator.service.isLoading()).toBe(false);
            expect(spectator.service.authorName()).toBe('nikolaya');
        });

        it('should not list the articles in work, which are not the author’s', () => {
            spectator.service.init({ author: 'nikolaya' });

            expect(inworkService.getInworkList).not.toHaveBeenCalled();
        });

        it('should start over for every author when the author is dropped', () => {
            spectator.service.init({ author: 'nikolaya' });
            articleService.getArticlesHistory.mockClear();

            spectator.service.onAuthorChange(undefined);

            expect(spectator.service.author()).toBeUndefined();
            expect(spectator.service.authorName()).toBeUndefined();
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ page: 1 }, 'articles');
            expect(inworkService.getInworkList).toHaveBeenCalled();
        });

        it('should look up another author rather than list the previous one', () => {
            spectator.service.init({ author: 'nikolaya' });
            articleService.getArticlesHistory.mockClear();
            userProfileService.getByLogin.mockReturnValue(of({ ...author, id: 502, login: 'ivan', name: 'Иван' }));

            spectator.service.onAuthorChange('ivan');

            expect(spectator.service.authorName()).toBe('Иван');
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ page: 1, authorId: 502 }, 'articles');
        });

        it('should not reload for the author it already lists', () => {
            spectator.service.init({ author: 'nikolaya' });
            articleService.getArticlesHistory.mockClear();

            spectator.service.onAuthorChange('nikolaya');

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });

        it('should leave the "my" filter for another author, whose versions are not the reader’s', () => {
            spectator.service.init();
            spectator.service.onFilterChange('my');
            articleService.getArticlesHistory.mockClear();

            spectator.service.onAuthorChange('nikolaya');

            expect(spectator.service.activeFilter()).toBe('all');
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ page: 1, authorId: 501 }, 'articles');
        });
    });

    describe('inwork actions', () => {
        it('should load inwork list on init in global all mode', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.init();

            expect(inworkService.getInworkList).toHaveBeenCalled();
        });

        it('should remove inwork item after cancel', () => {
            inworkService.getInworkList.mockReturnValue(
                of([
                    createMockInworkItem({ title: 'Remove me', id: 1 }),
                    createMockInworkItem({ title: 'Keep me', id: 2 }),
                ]),
            );
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            spectator.service.onCancelInwork('Remove me');

            const inworkItems = spectator.service.displayItems().filter(item => item.type === 'inwork-item');
            expect(inworkService.clearEditing).toHaveBeenCalledWith('Remove me');
            expect(inworkItems).toHaveLength(1);
            expect(inworkItems[0]).toMatchObject({ data: expectObjectLike<InworkItem>({ title: 'Keep me' }) });
        });

        it('should show error notification when cancel fails', () => {
            inworkService.getInworkList.mockReturnValue(of([createMockInworkItem({ title: 'Fail me', id: 1 })]));
            inworkService.clearEditing.mockReturnValue(throwError(() => new Error('Network error')));
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            spectator.service.onCancelInwork('Fail me');

            const notificationService = spectator.inject(NotificationService);
            expect(notificationService.error).toHaveBeenCalledWith('Не удалось снять метку редактирования');
            const inworkItems = spectator.service.displayItems().filter(item => item.type === 'inwork-item');
            expect(inworkItems).toHaveLength(1);
        });
    });

    describe('applyModeration', () => {
        const versionsOf = () =>
            spectator.service.displayItems().flatMap(item => (item.type === 'version' ? [item.data] : []));
        const approval: ModerationResult = {
            versionId: 2,
            articleId: 100,
            approved: ApprovalStatus.Approved,
            comment: 'Хорошо',
        };

        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(
                of(
                    createMockResponse(
                        [
                            createMockHistoryItem({ versionId: 2, approved: ApprovalStatus.Pending }),
                            createMockHistoryItem({ versionId: 1, approved: ApprovalStatus.Pending }),
                        ],
                        2,
                    ),
                ),
            );
            spectator.service.init();
        });

        it('should show the decision on the moderated version right away', () => {
            articleService.getArticlesHistory.mockReturnValue(NEVER);

            spectator.service.applyModeration(approval);

            expect(versionsOf()).toEqual([
                expectObjectLike<ArticleHistoryItem>({
                    versionId: 2,
                    approved: ApprovalStatus.Approved,
                    comment: 'Хорошо',
                }),
                expectObjectLike<ArticleHistoryItem>({ versionId: 1, approved: ApprovalStatus.Pending }),
            ]);
        });

        it('should refresh the rows of the moderated article from the server, in place', () => {
            articleService.getArticlesHistory.mockReturnValue(
                of(
                    createMockResponse([
                        createMockHistoryItem({ versionId: 3, approved: ApprovalStatus.Pending }),
                        createMockHistoryItem({ versionId: 2, approved: ApprovalStatus.Approved, comment: 'Хорошо' }),
                        createMockHistoryItem({ versionId: 1, approved: ApprovalStatus.Approved }),
                    ]),
                ),
            );

            spectator.service.applyModeration(approval);

            expect(articleService.getArticlesHistory).toHaveBeenLastCalledWith(
                { articleId: 100, pageSize: 100 },
                'articles',
            );
            expect(versionsOf()).toEqual([
                expectObjectLike<ArticleHistoryItem>({
                    versionId: 2,
                    approved: ApprovalStatus.Approved,
                    comment: 'Хорошо',
                }),
                expectObjectLike<ArticleHistoryItem>({ versionId: 1, approved: ApprovalStatus.Approved, comment: '' }),
            ]);
        });

        it('should keep the decision and log when the refresh fails', () => {
            const error = new Error('Network error');
            articleService.getArticlesHistory.mockReturnValue(throwError(() => error));

            spectator.service.applyModeration(approval);

            expect(versionsOf()[0]).toEqual(
                expectObjectLike<ArticleHistoryItem>({ versionId: 2, approved: ApprovalStatus.Approved }),
            );
            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).toHaveBeenCalledWith(
                'Failed to refresh the moderated article',
                error,
            );
        });

        describe('edit size', () => {
            const rewriteSized = { added: 900, removed: 40 };

            beforeEach(() => {
                articleService.getArticlesHistory.mockReturnValue(
                    of(
                        createMockResponse(
                            [
                                createMockHistoryItem({
                                    versionId: 2,
                                    approved: ApprovalStatus.Pending,
                                    editSize: rewriteSized,
                                }),
                                createMockHistoryItem({ versionId: 1, approved: ApprovalStatus.Pending }),
                            ],
                            2,
                        ),
                    ),
                );
                spectator.service.onFilterChange('unchecked');
            });

            it('takes the size the server recounted once an earlier version is approved', () => {
                articleService.getArticlesHistory.mockReturnValue(
                    of(
                        createMockResponse([
                            createMockHistoryItem({
                                versionId: 2,
                                approved: ApprovalStatus.Pending,
                                editSize: { added: 1, removed: 1 },
                            }),
                            createMockHistoryItem({ versionId: 1, approved: ApprovalStatus.Approved }),
                        ]),
                    ),
                );

                spectator.service.applyModeration({ ...approval, versionId: 1 });

                expect(versionsOf()[0]).toEqual(
                    expectObjectLike<ArticleHistoryItem>({ versionId: 2, editSize: { added: 1, removed: 1 } }),
                );
            });

            it('keeps the size of a version the moderation left pending while the refresh is on its way', () => {
                articleService.getArticlesHistory.mockReturnValue(NEVER);

                spectator.service.applyModeration({
                    ...approval,
                    approved: ApprovalStatus.Pending,
                    comment: 'Уточните источник',
                });

                expect(versionsOf()[0]).toEqual(
                    expectObjectLike<ArticleHistoryItem>({
                        versionId: 2,
                        comment: 'Уточните источник',
                        editSize: rewriteSized,
                    }),
                );
            });
        });
    });

    describe('infinite scroll', () => {
        it('should load more items when triggered', () => {
            const firstPage = [createMockHistoryItem({ versionId: 1 }), createMockHistoryItem({ versionId: 2 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(firstPage, 50)));
            spectator.service.init();

            articleService.getArticlesHistory.mockClear();
            const secondPage = [createMockHistoryItem({ versionId: 3 })];
            articleService.getArticlesHistory.mockReturnValue(of({ ...createMockResponse(secondPage, 50), page: 2 }));

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 2,
                },
                'articles',
            );
        });

        it('should load more with articleId', () => {
            const articleId = signal<number | undefined>(100);
            const firstPage = [
                createMockHistoryItem({ versionId: 1, articleId: 100 }),
                createMockHistoryItem({ versionId: 2, articleId: 100 }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(firstPage, 50)));
            spectator.service.init({ articleId });

            articleService.getArticlesHistory.mockClear();
            const secondPage = [createMockHistoryItem({ versionId: 3, articleId: 100 })];
            articleService.getArticlesHistory.mockReturnValue(of({ ...createMockResponse(secondPage, 50), page: 2 }));

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 2,
                    articleId: 100,
                },
                'articles',
            );
        });

        it('should keep existing items when loadMore fails', () => {
            const firstPage = [createMockHistoryItem({ versionId: 1 }), createMockHistoryItem({ versionId: 2 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(firstPage, 50)));
            spectator.service.init();

            expect(spectator.service.hasItems()).toBe(true);

            articleService.getArticlesHistory.mockReturnValue(throwError(() => new Error('Network error')));
            spectator.service.onLoadMore();

            expect(spectator.service.hasItems()).toBe(true);
            expect(spectator.service.hasError()).toBe(false);
            expect(spectator.service.isLoadingMore()).toBe(false);
        });

        it('should not load more when all items loaded', () => {
            const items = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));
            spectator.service.init();

            articleService.getArticlesHistory.mockClear();
            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });
    });

    describe('when a version saved meanwhile shifts the pages', () => {
        const versions = (...ids: number[]) => ids.map(versionId => createMockHistoryItem({ versionId }));

        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(versions(5, 4), 50)));
            spectator.service.init();
            articleService.getArticlesHistory.mockReturnValue(
                of({ ...createMockResponse(versions(4, 3), 50), page: 2 }),
            );
            spectator.service.onLoadMore();
        });

        it('shows the version the next page repeats once', () => {
            expect(
                spectator.service
                    .displayItems()
                    .flatMap(item => (item.type === 'version' ? [item.data.versionId] : [])),
            ).toEqual([5, 4, 3]);
        });

        /** The rows never add up to the total then, and past the last page the server repeats it. */
        it('asks for nothing past the last page', () => {
            articleService.getArticlesHistory.mockClear();

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });
    });

    /** The server lists pending versions only, so a decided one leaves its list and the later pages move up. */
    describe('when the moderator decides versions under «Непроверенные»', () => {
        const PAGE_SIZE = 2;
        let pendingIds: readonly number[];

        const servePage = ({ page = 1, articleId }: ArticleHistoryParams = {}): Observable<ArticleHistoryResponse> => {
            if (articleId !== undefined) return NEVER;
            if (page < 1) return throwError(() => new HttpErrorResponse({ status: 400 }));
            return of({
                items: pendingIds
                    .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                    .map(versionId => createMockHistoryItem({ versionId, approved: ApprovalStatus.Pending })),
                total: pendingIds.length,
                page,
                pageSize: PAGE_SIZE,
                totalPages: Math.ceil(pendingIds.length / PAGE_SIZE),
            });
        };
        const approve = (...versionIds: readonly number[]): void => {
            pendingIds = pendingIds.filter(id => !versionIds.includes(id));
            versionIds.forEach(versionId =>
                spectator.service.applyModeration({
                    versionId,
                    articleId: 100,
                    approved: ApprovalStatus.Approved,
                    comment: '',
                }),
            );
        };
        const shownIds = (): readonly number[] =>
            spectator.service.displayItems().flatMap(item => (item.type === 'version' ? [item.data.versionId] : []));
        /** Asks as the virtual scroller does: until the rows add up to the total. */
        const loadToTheEnd = (): void => {
            for (let i = 0; i < 10; i++) {
                if (spectator.service.displayItems().length < spectator.service.displayTotalItems()) {
                    spectator.service.onLoadMore();
                }
            }
        };

        beforeEach(() => {
            pendingIds = [6, 5, 4, 3, 2, 1];
            articleService.getArticlesHistory.mockImplementation(servePage);
            spectator.service.init();
            spectator.service.onFilterChange('unchecked');
        });

        it('still shows every pending version', () => {
            approve(6);

            loadToTheEnd();

            expect(shownIds()).toEqual([6, 5, 4, 3, 2, 1]);
        });

        it('still shows every pending version when the decided ones fill more than a page', () => {
            spectator.service.onLoadMore();
            approve(6, 5, 4);

            loadToTheEnd();

            expect(shownIds()).toEqual([6, 5, 4, 3, 2, 1]);
        });

        it('never asks for a page before the first, which the API refuses', () => {
            spectator.service.onLoadMore();
            approve(6, 5, 4);
            // Two versions saved meanwhile fill the first page, so more rows are pending than one page holds.
            pendingIds = [8, 7, ...pendingIds];
            spectator.service.onLoadMore();
            approve(8, 7, 3);

            loadToTheEnd();

            expect([...shownIds()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        });

        it('still shows every pending version after a page that failed to load', () => {
            approve(6);
            articleService.getArticlesHistory.mockReturnValueOnce(throwError(() => new Error('Network error')));

            loadToTheEnd();

            expect(shownIds()).toEqual([6, 5, 4, 3, 2, 1]);
        });

        it('asks for nothing more once the whole list is loaded', () => {
            loadToTheEnd();
            approve(6);
            articleService.getArticlesHistory.mockClear();

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).not.toHaveBeenCalled();
        });

        it('goes on to the next page under a filter that keeps the decided versions', () => {
            spectator.service.onFilterChange('all');
            spectator.service.applyModeration({
                versionId: 6,
                articleId: 100,
                approved: ApprovalStatus.Approved,
                comment: '',
            });

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).toHaveBeenLastCalledWith({ page: 2 }, 'articles');
        });
    });

    describe('when a newer load replaces one still in flight', () => {
        const versionIdsShown = () =>
            spectator.service.displayItems().flatMap(item => (item.type === 'version' ? [item.data.versionId] : []));
        const answer = (versionId: number, total = 1) =>
            createMockResponse([createMockHistoryItem({ versionId })], total);

        it('shows the current filter when the previous filter answers last', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1)));
            spectator.service.init();
            const unchecked = new Subject<ArticleHistoryResponse>();
            const all = new Subject<ArticleHistoryResponse>();
            articleService.getArticlesHistory.mockReturnValueOnce(unchecked).mockReturnValueOnce(all);

            spectator.service.onFilterChange('unchecked');
            spectator.service.onFilterChange('all');
            unchecked.next(answer(10));

            expect(versionIdsShown()).toEqual([]);
            expect(spectator.service.isLoading()).toBe(true);

            all.next(answer(20));

            expect(versionIdsShown()).toEqual([20]);
            expect(spectator.service.isLoading()).toBe(false);
        });

        it('shows the current hide-cancelled setting when the previous one answers last', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1)));
            spectator.service.init();
            const hiding = new Subject<ArticleHistoryResponse>();
            articleService.getArticlesHistory.mockReturnValueOnce(hiding).mockReturnValueOnce(of(answer(20)));

            spectator.service.onHideCancelledChange(true);
            spectator.service.onHideCancelledChange(false);
            hiding.next(answer(10));

            expect(versionIdsShown()).toEqual([20]);
        });

        it('drops a load-more page of the previous filter', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1, 50)));
            spectator.service.init();
            const nextPage = new Subject<ArticleHistoryResponse>();
            articleService.getArticlesHistory.mockReturnValueOnce(nextPage).mockReturnValueOnce(of(answer(10)));

            spectator.service.onLoadMore();
            spectator.service.onFilterChange('unchecked');
            nextPage.next(answer(2, 50));

            expect(versionIdsShown()).toEqual([10]);
            expect(spectator.service.displayTotalItems()).toBe(2);
            expect(spectator.service.isLoadingMore()).toBe(false);
        });

        it('asks for page 2 of the new filter after dropping a load-more page', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1, 50)));
            spectator.service.init();
            articleService.getArticlesHistory.mockReturnValueOnce(NEVER).mockReturnValueOnce(of(answer(10, 50)));
            spectator.service.onLoadMore();
            spectator.service.onFilterChange('unchecked');
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(NEVER);

            spectator.service.onLoadMore();

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                { page: 2, approved: ApprovalStatus.Pending },
                'articles',
            );
        });

        it('drops the previous answer when the new filter cannot be loaded', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1)));
            spectator.service.init();
            const unchecked = new Subject<ArticleHistoryResponse>();
            articleService.getArticlesHistory.mockReturnValueOnce(unchecked);
            spectator.service.onFilterChange('unchecked');
            userSubject.next(undefined);

            spectator.service.onFilterChange('my');
            unchecked.next(answer(10));

            expect(spectator.service.hasItems()).toBe(false);
            expect(spectator.service.isLoading()).toBe(false);
        });

        it('still loads the next filter after a failed load', () => {
            articleService.getArticlesHistory.mockReturnValue(of(answer(1)));
            spectator.service.init();
            articleService.getArticlesHistory
                .mockReturnValueOnce(throwError(() => new Error('Network error')))
                .mockReturnValueOnce(of(answer(20)));

            spectator.service.onFilterChange('unchecked');
            spectator.service.onFilterChange('all');

            expect(versionIdsShown()).toEqual([20]);
        });

        it('drops the articles in work that answer after the filter left «all»', () => {
            const inwork = new Subject<InworkItem[]>();
            inworkService.getInworkList.mockReturnValue(inwork);
            articleService.getArticlesHistory.mockReturnValue(of(answer(1)));
            spectator.service.init();

            spectator.service.onFilterChange('unchecked');
            inwork.next([createMockInworkItem({ id: 10 })]);

            expect(spectator.service.inworkVersionIds()).toEqual(new Set());
        });
    });

    describe('displayTotalItems', () => {
        it('should return 0 when no items', () => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.init();

            expect(spectator.service.displayTotalItems()).toBe(0);
        });

        it('should include inwork header and items when history is empty', () => {
            inworkService.getInworkList.mockReturnValue(of([createMockInworkItem(), createMockInworkItem({ id: 2 })]));
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.init();

            expect(spectator.service.displayTotalItems()).toBe(3);
        });

        it('should return loaded display count when all loaded', () => {
            const items = [
                createMockHistoryItem({
                    versionId: 1,
                    date: new Date('2025-01-15T14:00:00'),
                }),
                createMockHistoryItem({
                    versionId: 2,
                    date: new Date('2025-01-15T13:00:00'),
                }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 2)));
            spectator.service.init();

            // 1 header + 2 versions = 3
            expect(spectator.service.displayTotalItems()).toBe(3);
        });

        it('should estimate total with unloaded items', () => {
            const items = [
                createMockHistoryItem({
                    versionId: 1,
                    date: new Date('2025-01-15T14:00:00'),
                }),
            ];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 50)));
            spectator.service.init();

            // 1 header + 1 version = 2 loaded display + (50 - 1) unloaded = 51
            expect(spectator.service.displayTotalItems()).toBe(51);
        });
    });

    describe('error handling', () => {
        it('should log error and set error state on failure', () => {
            const error = new Error('Network error');
            articleService.getArticlesHistory.mockReturnValue(throwError(() => error));
            spectator.service.init();

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).toHaveBeenCalledWith('Failed to load article history', error);
            expect(spectator.service.isLoading()).toBe(false);
            expect(spectator.service.hasError()).toBe(true);
        });

        it('should log error when articleId is not available', () => {
            const articleId = signal<number | undefined>(undefined);
            spectator.service.init({ articleId });

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).toHaveBeenCalledWith(
                'Cannot load history: article ID not available',
            );
        });
    });

    describe('hideCancelled', () => {
        beforeEach(() => {
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
        });

        it('should default to false', () => {
            spectator.service.init();
            expect(spectator.service.hideCancelled()).toBe(false);
        });

        it('should restore hideCancelled from storage on init', () => {
            storageService.get.mockReturnValue(true);
            spectator.service.init();

            expect(storageService.get).toHaveBeenCalledWith('history.hideCancelled');
            expect(spectator.service.hideCancelled()).toBe(true);
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    excludeCancelled: true,
                },
                'articles',
            );
        });

        it('should reload with excludeCancelled when toggled on', () => {
            spectator.service.init();
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onHideCancelledChange(true);

            expect(spectator.service.hideCancelled()).toBe(true);
            expect(storageService.set).toHaveBeenCalledWith('history.hideCancelled', true);
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    excludeCancelled: true,
                },
                'articles',
            );
        });

        it('should reload without excludeCancelled when toggled off', () => {
            storageService.get.mockReturnValue(true);
            spectator.service.init();
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onHideCancelledChange(false);

            expect(spectator.service.hideCancelled()).toBe(false);
            expect(storageService.set).toHaveBeenCalledWith('history.hideCancelled', false);
            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                },
                'articles',
            );
        });

        it('should reset items and page when toggling', () => {
            const items = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 50)));
            spectator.service.init();
            spectator.service.onLoadMore();

            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.onHideCancelledChange(true);

            expect(articleService.getArticlesHistory).toHaveBeenLastCalledWith(
                {
                    page: 1,
                    excludeCancelled: true,
                },
                'articles',
            );
        });

        it('should combine excludeCancelled with active filter', () => {
            spectator.service.init();
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onHideCancelledChange(true);
            articleService.getArticlesHistory.mockClear();
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));

            spectator.service.onFilterChange('unchecked');

            expect(articleService.getArticlesHistory).toHaveBeenCalledWith(
                {
                    page: 1,
                    approved: 0,
                    excludeCancelled: true,
                },
                'articles',
            );
        });
    });

    describe('review summaries', () => {
        function createSummary(overrides: Partial<ReviewSummary> = {}): ReviewSummary {
            return {
                versionId: 1,
                needsMyVote: false,
                voters: {},
                ...overrides,
            };
        }

        it('fetches summaries for loaded version ids and exposes them by id', () => {
            const items = [createMockHistoryItem({ versionId: 1 }), createMockHistoryItem({ versionId: 2 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 2)));
            const summary = createSummary({ versionId: 1, voters: { [ReviewStatus.Disagree]: ['Анна'] } });
            reviewService.getSummary.mockReturnValue(of([summary]));

            spectator.service.init();

            expect(reviewService.getSummary).toHaveBeenCalledWith('article', [1, 2]);
            expect(spectator.service.reviewSummaries().get(1)).toEqual(summary);
            expect(spectator.service.reviewSummaries().get(2)).toBeUndefined();
        });

        it('requests only newly loaded ids on load more', () => {
            const firstPage = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(firstPage, 50)));
            spectator.service.init();
            expect(reviewService.getSummary).toHaveBeenCalledWith('article', [1]);

            reviewService.getSummary.mockClear();
            reviewService.getSummary.mockReturnValue(of([]));
            const secondPage = [createMockHistoryItem({ versionId: 2 })];
            articleService.getArticlesHistory.mockReturnValue(of({ ...createMockResponse(secondPage, 50), page: 2 }));

            spectator.service.onLoadMore();

            expect(reviewService.getSummary).toHaveBeenCalledWith('article', [2]);
        });

        it('clears summaries when the filter changes', () => {
            const items = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));
            reviewService.getSummary.mockReturnValue(of([createSummary({ versionId: 1 })]));
            spectator.service.init();
            expect(spectator.service.reviewSummaries().size).toBe(1);

            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse()));
            spectator.service.onFilterChange('unchecked');

            expect(spectator.service.reviewSummaries().size).toBe(0);
        });

        it('drops in-flight summaries from the previous filter without overwriting fresh ones', () => {
            const items = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));

            // First filter: summary request stays in flight.
            const staleSummary = new Subject<readonly ReviewSummary[]>();
            reviewService.getSummary.mockReturnValueOnce(staleSummary);
            spectator.service.init();

            // Switching the filter resets and issues a fresh request that resolves now.
            reviewService.getSummary.mockReturnValueOnce(
                of([createSummary({ versionId: 1, voters: { [ReviewStatus.Approve]: ['Анна'] } })]),
            );
            spectator.service.onFilterChange('unchecked');

            // The stale request from the previous filter resolves late.
            staleSummary.next([createSummary({ versionId: 1, voters: { [ReviewStatus.Disagree]: ['Борис'] } })]);
            staleSummary.complete();

            const summary = spectator.service.reviewSummaries().get(1);
            expect(summary?.voters).toEqual({ [ReviewStatus.Approve]: ['Анна'] });
        });

        describe('when the reviews of a version change', () => {
            beforeEach(() => {
                const items = [createMockHistoryItem({ versionId: 1 })];
                articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));
                reviewService.getSummary.mockReturnValue(
                    of([createSummary({ versionId: 1, voters: { [ReviewStatus.Disagree]: ['Борис'] } })]),
                );
                spectator.service.init();
                reviewService.getSummary.mockClear();
            });

            it('reloads the summary of that version', () => {
                const fresh = createSummary({ versionId: 1, voters: { [ReviewStatus.Approve]: ['Анна'] } });
                reviewService.getSummary.mockReturnValue(of([fresh]));

                reviewsChangedSubject.next({ type: 'article', versionId: 1, reviews: [] });

                expect(reviewService.getSummary).toHaveBeenCalledWith('article', [1]);
                expect(spectator.service.reviewSummaries().get(1)).toEqual(fresh);
            });

            it('drops the summary of a version the answer leaves out, which has nothing left to show', () => {
                reviewService.getSummary.mockReturnValue(of([]));

                reviewsChangedSubject.next({ type: 'article', versionId: 1, reviews: [] });

                expect(spectator.service.reviewSummaries().has(1)).toBe(false);
            });

            it('keeps the summary when the reload fails', () => {
                reviewService.getSummary.mockReturnValue(throwError(() => new Error('offline')));

                reviewsChangedSubject.next({ type: 'article', versionId: 1, reviews: [] });

                expect(spectator.service.reviewSummaries().has(1)).toBe(true);
            });

            it('outlasts the page summaries that were still loading when the reviews changed', () => {
                const page = new Subject<readonly ReviewSummary[]>();
                reviewService.getSummary.mockReturnValueOnce(page);
                spectator.service.onFilterChange('unchecked');
                const fresh = createSummary({ versionId: 1, voters: { [ReviewStatus.Approve]: ['Анна'] } });
                reviewService.getSummary.mockReturnValue(of([fresh]));

                reviewsChangedSubject.next({ type: 'article', versionId: 1, reviews: [] });
                page.next([createSummary({ versionId: 1, voters: { [ReviewStatus.Disagree]: ['Борис'] } })]);
                page.complete();

                expect(spectator.service.reviewSummaries().get(1)).toEqual(fresh);
            });

            it('ignores a news version while the list shows articles', () => {
                reviewsChangedSubject.next({ type: 'news', versionId: 1, reviews: [] });

                expect(reviewService.getSummary).not.toHaveBeenCalled();
            });
        });

        it('degrades to no badges when the summary request fails', () => {
            const items = [createMockHistoryItem({ versionId: 1 })];
            articleService.getArticlesHistory.mockReturnValue(of(createMockResponse(items, 1)));
            reviewService.getSummary.mockReturnValue(throwError(() => new Error('feature off')));

            spectator.service.init();

            expect(spectator.service.reviewSummaries().size).toBe(0);
            expect(spectator.service.hasItems()).toBe(true);
        });
    });
});
