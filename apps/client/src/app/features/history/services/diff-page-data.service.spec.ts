import { createRouteSnapshot } from '../../../shared/testing/route-testing.helper';
import { UrlSegment } from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { ApprovalStatus, VersionPairs } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { first, of, Subject, Subscription, throwError } from 'rxjs';
import { ArticleService } from '../../../services/articles/article.service';
import { DiffPageDataService } from './diff-page-data.service';

const MOCK_VERSION_PAIRS: VersionPairs = {
    current: {
        articleId: 1,
        versionId: 10,
        content: 'current content',
        author: 'Author A',
        date: new Date('2025-06-15T12:00:00'),
        title: 'Test Article',
        info: 'current info',
        approved: ApprovalStatus.Pending,
        comment: '',
    },
    previous: {
        articleId: 1,
        versionId: 5,
        content: 'previous content',
        author: 'Author B',
        date: new Date('2025-06-10T10:00:00'),
        title: 'Test Article',
        info: 'previous info',
        approved: ApprovalStatus.Approved,
        comment: '',
    },
};

describe('DiffPageDataService', () => {
    let spectator: SpectatorService<DiffPageDataService>;

    const createService = createServiceFactory({
        service: DiffPageDataService,
        providers: [mockLoggerProvider(), { provide: ArticleService, useValue: { getVersionPairs: jest.fn() } }],
    });

    describe('page kind', () => {
        it('should compare article versions when the route names no kind', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({ providers: [{ provide: ArticleService, useValue: articleService }] });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();

            expect(spectator.service.kind()).toBe('articles');
            expect(articleService.getVersionPairs).toHaveBeenCalledWith(10, undefined, 'articles');
        });

        it('should compare news versions on a news route', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({ providers: [{ provide: ArticleService, useValue: articleService }] });

            spectator.service.load(createRouteSnapshot({ id: '10' }, undefined, {}, { kind: 'news' })).subscribe();

            expect(spectator.service.kind()).toBe('news');
            expect(articleService.getVersionPairs).toHaveBeenCalledWith(10, undefined, 'news');
        });
    });

    describe('load with single version ID', () => {
        it('should load version pairs with id param', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();

            expect(articleService.getVersionPairs).toHaveBeenCalledWith(10, undefined, 'articles');
            expect(spectator.service.error()).toBeUndefined();
            expect(spectator.service.versionPairs()).toEqual(MOCK_VERSION_PAIRS);
        });

        it('should load version pairs with id1 param', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '15' })).subscribe();

            expect(articleService.getVersionPairs).toHaveBeenCalledWith(15, undefined, 'articles');
            expect(spectator.service.versionPairs()).toEqual(MOCK_VERSION_PAIRS);
        });
    });

    describe('load with two version IDs', () => {
        it('should sort IDs and pass older as second param', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '10', id2: '5' })).subscribe();

            expect(articleService.getVersionPairs).toHaveBeenCalledWith(10, 5, 'articles');
        });

        it('should sort IDs correctly when id1 < id2', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '3', id2: '20' })).subscribe();

            expect(articleService.getVersionPairs).toHaveBeenCalledWith(20, 3, 'articles');
        });
    });

    describe('load with invalid params', () => {
        it('should set error for non-numeric id', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id: 'abc' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        it('should set error for zero id', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id: '0' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        it('should set error for negative id', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id: '-5' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        it('should set error for missing id params', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({})).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        it('should set error for invalid id2 when id1 is valid', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id1: '10', id2: 'abc' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        it('should set error for zero id2', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id1: '10', id2: '0' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
        });

        // parseInt() read a prefix and dropped the rest, so the first two once
        // resolved to version 42 under an address the route never names. The hex
        // form was already rejected here, by parseInt('0x2a', 10) answering 0.
        const MALFORMED_IDS = [
            ['with trailing garbage', '42abc'],
            ['padded with a leading zero', '042'],
            ['hexadecimal', '0x2a'],
        ];

        it.each(MALFORMED_IDS)('should set error for an id1 %s, without asking the API', (_case, id1) => {
            const articleService = { getVersionPairs: jest.fn() };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1 })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(articleService.getVersionPairs).not.toHaveBeenCalled();
        });

        it.each(MALFORMED_IDS)('should set error for an id2 %s, without asking the API', (_case, id2) => {
            const articleService = { getVersionPairs: jest.fn() };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '10', id2 })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(articleService.getVersionPairs).not.toHaveBeenCalled();
        });
    });

    describe('load with matrix params', () => {
        it('should set error when a segment carries matrix params, without asking the API', () => {
            // Angular merges `;id1=10` over the positional `1`, so the paramMap
            // reads version 10 under an address the route pattern never named.
            const articleService = { getVersionPairs: jest.fn() };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service
                .load(createRouteSnapshot({ id1: '10' }, [new UrlSegment('1', { id1: '10' })]))
                .subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(articleService.getVersionPairs).not.toHaveBeenCalled();
        });

        it('should reject `/articles/diff/7/9;id2=` before it reaches the id2 branch', () => {
            const articleService = { getVersionPairs: jest.fn() };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service
                .load(
                    createRouteSnapshot({ id1: '7', id2: '' }, [
                        new UrlSegment('7', {}),
                        new UrlSegment('9', { id2: '' }),
                    ]),
                )
                .subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(articleService.getVersionPairs).not.toHaveBeenCalled();
        });

        it('should not leave the comparison of the id it shadows under a matrix address', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });
            spectator.service.load(createRouteSnapshot({ id1: '10' })).subscribe();

            spectator.service
                .load(createRouteSnapshot({ id1: '10' }, [new UrlSegment('1', { id1: '10' })]))
                .subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(spectator.service.versionPairs()).toBeUndefined();
            expect(articleService.getVersionPairs).toHaveBeenCalledTimes(1);
        });
    });

    describe('load with an empty second version id', () => {
        // `load()` takes any snapshot, and an absent id2 is what sends the page
        // down the "diff against the predecessor" path. An empty one is not that.
        it('should set error rather than diff id1 against its predecessor', () => {
            const articleService = { getVersionPairs: jest.fn() };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '7', id2: '' })).subscribe();

            expect(spectator.service.error()).toBe('Неверный ID версии');
            expect(articleService.getVersionPairs).not.toHaveBeenCalled();
        });
    });

    describe('load error handling', () => {
        it('should set generic error on API failure', () => {
            const articleService = {
                getVersionPairs: jest.fn().mockReturnValue(throwError(() => ({ error: { errorCode: 'UNKNOWN' } }))),
            };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();

            expect(spectator.service.error()).toBe('Ошибка загрузки данных');
        });

        it('should say so when the version has nothing before it, and compare nothing', () => {
            const articleService = {
                getVersionPairs: jest.fn().mockReturnValue(of({ current: MOCK_VERSION_PAIRS.current })),
            };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });
            let pairs: unknown = 'not answered';

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe(result => (pairs = result));

            expect(pairs).toBeUndefined();
            expect(spectator.service.error()).toBe('Предыдущая версия не найдена');
            expect(spectator.service.versionPairs()).toBeUndefined();
            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).not.toHaveBeenCalled();
        });

        it('should log error on API failure', () => {
            const apiError = { error: { errorCode: 'UNKNOWN' } };
            const articleService = {
                getVersionPairs: jest.fn().mockReturnValue(throwError(() => apiError)),
            };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).toHaveBeenCalled();
        });
    });

    describe('initial state', () => {
        it('should start with no error', () => {
            spectator = createService();

            expect(spectator.service.error()).toBeUndefined();
        });

        it('should start with no version pairs', () => {
            spectator = createService();

            expect(spectator.service.versionPairs()).toBeUndefined();
        });
    });

    describe('id1 takes precedence over id', () => {
        it('should prefer id1 param over id param', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id1: '20', id: '10' })).subscribe();

            expect(articleService.getVersionPairs).toHaveBeenCalledWith(20, undefined, 'articles');
        });
    });

    describe('a comparison left before it loaded', () => {
        /** The requests sent for each version, the oldest first. */
        let requests: Map<number, Subject<VersionPairs>[]>;

        beforeEach(() => {
            requests = new Map();
            const getVersionPairs = jest.fn((versionId: number) => {
                const answer = new Subject<VersionPairs>();
                requests.set(versionId, [...(requests.get(versionId) ?? []), answer]);
                return answer;
            });
            spectator = createService({ providers: [{ provide: ArticleService, useValue: { getVersionPairs } }] });
        });

        /** Reads the load as the router reads a resolver; unsubscribing is a cancelled navigation. */
        function open(versionId: number): Subscription {
            return spectator.service
                .load(createRouteSnapshot({ id: String(versionId) }))
                .pipe(first())
                .subscribe();
        }

        function request(versionId: number, attempt = 0): Subject<VersionPairs> {
            const answer = requests.get(versionId)?.[attempt];
            if (!answer) throw new Error(`Version ${versionId} was not asked for ${attempt + 1} time(s)`);
            return answer;
        }

        function pairsOf(versionId: number): VersionPairs {
            return { ...MOCK_VERSION_PAIRS, current: { ...MOCK_VERSION_PAIRS.current, versionId } };
        }

        function expectShown(versionId: number): void {
            expect(spectator.service.versionPairs()?.current.versionId).toBe(versionId);
            expect(spectator.service.error()).toBeUndefined();
        }

        it('should keep the comparison opened after it when it answers last', () => {
            open(10).unsubscribe();
            open(20);

            request(20).next(pairsOf(20));
            request(10).next(pairsOf(10));

            expectShown(20);
        });

        it('should leave no error over the comparison opened after it when it fails', () => {
            open(10).unsubscribe();
            open(20);

            request(10).error(new Error('timeout'));
            request(20).next(pairsOf(20));

            expectShown(20);
        });

        it('should leave no error over the comparison opened after it when it has nothing before it', () => {
            open(10).unsubscribe();
            open(20);

            request(10).next({ current: pairsOf(10).current });
            request(20).next(pairsOf(20));

            expectShown(20);
        });

        it('should show the comparison the reader came back to, whatever its first request answers', () => {
            open(10).unsubscribe();
            open(20).unsubscribe();
            open(10);

            request(10).error(new Error('timeout'));
            request(10, 1).next(pairsOf(10));

            expectShown(10);
        });

        it('should give the page back the comparison it took away', () => {
            open(10);
            request(10).next(pairsOf(10));

            open(20).unsubscribe();

            expectShown(10);
        });
    });

    describe('a comparison opened from another one', () => {
        it('should take the one on screen away while the next one loads', () => {
            const next = new Subject<VersionPairs>();
            const getVersionPairs = jest.fn().mockReturnValueOnce(of(MOCK_VERSION_PAIRS)).mockReturnValueOnce(next);
            spectator = createService({ providers: [{ provide: ArticleService, useValue: { getVersionPairs } }] });
            spectator.service
                .load(createRouteSnapshot({ id: '10' }))
                .pipe(first())
                .subscribe();

            spectator.service
                .load(createRouteSnapshot({ id: '20' }))
                .pipe(first())
                .subscribe();

            expect(spectator.service.versionPairs()).toBeUndefined();
        });

        it.each([
            ['fails', throwError(() => new Error('timeout')), 'Ошибка загрузки данных'],
            ['has nothing before it', of({ current: MOCK_VERSION_PAIRS.current }), 'Предыдущая версия не найдена'],
        ])('should not leave the one on screen under the error of one that %s', (_case, answer, error) => {
            const getVersionPairs = jest.fn().mockReturnValueOnce(of(MOCK_VERSION_PAIRS)).mockReturnValueOnce(answer);
            spectator = createService({ providers: [{ provide: ArticleService, useValue: { getVersionPairs } }] });
            spectator.service
                .load(createRouteSnapshot({ id: '10' }))
                .pipe(first())
                .subscribe();

            spectator.service
                .load(createRouteSnapshot({ id: '20' }))
                .pipe(first())
                .subscribe();

            expect(spectator.service.versionPairs()).toBeUndefined();
            expect(spectator.service.error()).toBe(error);
        });
    });

    describe('opening the same comparison again', () => {
        it('should load it anew, clearing the error of the time it failed', () => {
            const getVersionPairs = jest
                .fn()
                .mockReturnValueOnce(throwError(() => new Error('timeout')))
                .mockReturnValueOnce(of(MOCK_VERSION_PAIRS));
            spectator = createService({ providers: [{ provide: ArticleService, useValue: { getVersionPairs } }] });
            const snapshot = createRouteSnapshot({ id: '10' });

            spectator.service.load(snapshot).subscribe();
            expect(spectator.service.error()).toBe('Ошибка загрузки данных');
            spectator.service.load(snapshot).subscribe();

            expect(spectator.service.error()).toBeUndefined();
            expect(spectator.service.versionPairs()).toEqual(MOCK_VERSION_PAIRS);
        });
    });

    describe('updateCurrentApproval', () => {
        it('should update approval status of current version', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();
            spectator.service.updateCurrentApproval(ApprovalStatus.Rejected);

            expect(spectator.service.versionPairs()?.current.approved).toBe(ApprovalStatus.Rejected);
        });

        it('should preserve other version pair fields', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();
            spectator.service.updateCurrentApproval(ApprovalStatus.Approved);

            const pairs = spectator.service.versionPairs();
            expect(pairs?.current.versionId).toBe(MOCK_VERSION_PAIRS.current.versionId);
            expect(pairs?.current.author).toBe(MOCK_VERSION_PAIRS.current.author);
            expect(pairs?.previous).toEqual(MOCK_VERSION_PAIRS.previous);
        });

        it('should update comment along with approval status', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();
            spectator.service.updateCurrentApproval(ApprovalStatus.Rejected, 'Rejection reason');

            const pairs = spectator.service.versionPairs();
            expect(pairs?.current.approved).toBe(ApprovalStatus.Rejected);
            expect(pairs?.current.comment).toBe('Rejection reason');
        });

        it('should clear comment when empty string provided', () => {
            const pairsWithComment: VersionPairs = {
                ...MOCK_VERSION_PAIRS,
                current: { ...MOCK_VERSION_PAIRS.current, comment: 'Old comment' },
            };
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(pairsWithComment)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();
            spectator.service.updateCurrentApproval(ApprovalStatus.Approved, '');

            expect(spectator.service.versionPairs()?.current.comment).toBe('');
        });

        it('should do nothing when no version pairs loaded', () => {
            spectator = createService();

            spectator.service.updateCurrentApproval(ApprovalStatus.Approved);

            expect(spectator.service.versionPairs()).toBeUndefined();
        });
    });

    describe('logging', () => {
        it('should log on successful load', () => {
            const articleService = { getVersionPairs: jest.fn().mockReturnValue(of(MOCK_VERSION_PAIRS)) };
            spectator = createService({
                providers: [{ provide: ArticleService, useValue: articleService }],
            });

            spectator.service.load(createRouteSnapshot({ id: '10' })).subscribe();

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.info).toHaveBeenCalledWith('Version pairs loaded', {
                currentId: 10,
                previousId: 5,
            });
        });

        it('should log error for invalid version ID', () => {
            spectator = createService();

            spectator.service.load(createRouteSnapshot({ id: 'invalid' })).subscribe();

            const loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(loggerService.mockLogger.error).toHaveBeenCalledWith('Invalid version ID in route', 'invalid');
        });
    });
});
