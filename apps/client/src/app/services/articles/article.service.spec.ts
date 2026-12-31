import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of, throwError } from 'rxjs';
import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ApprovalStatus,
    ArticleHistoryItemDto,
    ArticleHistoryResponseDto,
    ArticleLinkedHereResponseDto,
    ArticlePreviewResponseDto,
    ArticleSearchResponseDto,
    ArticleVersionDto,
    ModerationResponseDto,
    RenameArticleResponseDto,
    SaveArticleVersionResponseDto,
    VersionPairsResponseDto,
} from '@drevo-web/shared';
import { ArticleApiService } from './article-api.service';
import { ArticleService } from './article.service';

describe('ArticleService', () => {
    let spectator: SpectatorService<ArticleService>;
    let articleApiService: jest.Mocked<ArticleApiService>;

    const createService = createServiceFactory({
        service: ArticleService,
        mocks: [ArticleApiService],
    });

    beforeEach(() => {
        spectator = createService();
        articleApiService = spectator.inject(ArticleApiService);
    });

    describe('getArticle', () => {
        const mockApiResponse: ArticleVersionDto = {
            articleId: 123,
            versionId: 456,
            title: 'Test Article',
            content: '<p>Content</p>',
            author: 'Test Author',
            date: '2024-01-15T10:00:00+00:00',
            redirect: 0,
        } as ArticleVersionDto;

        it('should call articleApiService.getArticle with correct id', () => {
            articleApiService.getArticle.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticle(123).subscribe();

            expect(articleApiService.getArticle).toHaveBeenCalledWith(123, 'articles');
        });

        it('should map API response to frontend model', done => {
            articleApiService.getArticle.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticle(123).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(456);
                expect(result.title).toBe('Test Article');
                expect(result.content).toBe('<p>Content</p>');
                expect(result.author).toBe('Test Author');
                expect(result.redirect).toBe(false);
                done();
            });
        });

        it('should convert date string to Date object', done => {
            articleApiService.getArticle.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticle(123).subscribe(result => {
                expect(result.date).toBeInstanceOf(Date);
                expect(result.date.toISOString()).toBe('2024-01-15T10:00:00.000Z');
                done();
            });
        });

        it('should map redirect=1 to true', done => {
            const redirectArticle: ArticleVersionDto = {
                ...mockApiResponse,
                redirect: 1,
            };
            articleApiService.getArticle.mockReturnValue(of(redirectArticle));

            spectator.service.getArticle(123).subscribe(result => {
                expect(result.redirect).toBe(true);
                done();
            });
        });
    });

    describe('getVersionShow', () => {
        const mockApiResponse: ArticleVersionDto = {
            articleId: 123,
            versionId: 789,
            title: 'Test Version',
            content: '<p>Content with <a href="/articles/8">link</a></p>',
            author: 'Version Author',
            date: '2024-02-20T15:30:00+00:00',
            redirect: 0,
            new: true,
            approved: 1,
            info: 'Version info text',
            comment: 'Editor comment',
        };

        it('should call articleApiService.getVersionShow with correct versionId', () => {
            articleApiService.getVersionShow.mockReturnValue(of(mockApiResponse));

            spectator.service.getVersionShow(789).subscribe();

            expect(articleApiService.getVersionShow).toHaveBeenCalledWith(789, 'articles');
        });

        it('should map API response to frontend model', done => {
            articleApiService.getVersionShow.mockReturnValue(of(mockApiResponse));

            spectator.service.getVersionShow(789).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(789);
                expect(result.title).toBe('Test Version');
                expect(result.author).toBe('Version Author');
                expect(result.redirect).toBe(false);
                expect(result.new).toBe(true);
                expect(result.approved).toBe(1);
                expect(result.info).toBe('Version info text');
                expect(result.comment).toBe('Editor comment');
                done();
            });
        });

        it('should convert date string to Date object', done => {
            articleApiService.getVersionShow.mockReturnValue(of(mockApiResponse));

            spectator.service.getVersionShow(789).subscribe(result => {
                expect(result.date).toBeInstanceOf(Date);
                expect(result.date.toISOString()).toBe('2024-02-20T15:30:00.000Z');
                done();
            });
        });
    });

    describe('getArticleVersion', () => {
        const mockApiResponse: ArticleVersionDto = {
            articleId: 123,
            versionId: 789,
            title: 'Test Article Version',
            content: '<p>Raw content with <a href="/articles/8">link</a></p>',
            author: 'Version Author',
            date: '2024-02-20T15:30:00+00:00',
            redirect: 0,
            new: true,
            approved: 1,
            info: 'Version info text',
            comment: 'Editor comment',
        };

        it('should call articleApiService.getArticleVersion with correct versionId', () => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe();

            expect(articleApiService.getArticleVersion).toHaveBeenCalledWith(789, 'articles');
        });

        it('should map API response to frontend model', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.articleId).toBe(123);
                expect(result.versionId).toBe(789);
                expect(result.title).toBe('Test Article Version');
                expect(result.author).toBe('Version Author');
                expect(result.redirect).toBe(false);
                done();
            });
        });

        it('should convert date string to Date object', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.date).toBeInstanceOf(Date);
                expect(result.date.toISOString()).toBe('2024-02-20T15:30:00.000Z');
                done();
            });
        });

        it('should map new field correctly', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.new).toBe(true);
                done();
            });
        });

        it('should map approved field correctly', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.approved).toBe(1);
                done();
            });
        });

        it('should map info field correctly', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.info).toBe('Version info text');
                done();
            });
        });

        it('should map comment field correctly', done => {
            articleApiService.getArticleVersion.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.comment).toBe('Editor comment');
                done();
            });
        });

        it('should map redirect=1 to true', done => {
            const redirectVersion: ArticleVersionDto = {
                ...mockApiResponse,
                redirect: 1,
            };
            articleApiService.getArticleVersion.mockReturnValue(of(redirectVersion));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.redirect).toBe(true);
                done();
            });
        });

        it('should handle new=false correctly', done => {
            const existingVersion: ArticleVersionDto = {
                ...mockApiResponse,
                new: false,
            };
            articleApiService.getArticleVersion.mockReturnValue(of(existingVersion));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.new).toBe(false);
                done();
            });
        });

        it('should handle different approved values', done => {
            const unapprovedVersion: ArticleVersionDto = {
                ...mockApiResponse,
                approved: -1,
            };
            articleApiService.getArticleVersion.mockReturnValue(of(unapprovedVersion));

            spectator.service.getArticleVersion(789).subscribe(result => {
                expect(result.approved).toBe(-1);
                done();
            });
        });
    });

    describe('searchArticles', () => {
        it('should call articleApiService.searchArticles with correct params', () => {
            const mockApiResponse: ArticleSearchResponseDto = {
                items: [{ id: 1, title: 'Test Article' }],
                total: 1,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            };
            articleApiService.searchArticles.mockReturnValue(of(mockApiResponse));

            spectator.service.searchArticles({ query: 'test' }).subscribe();

            expect(articleApiService.searchArticles).toHaveBeenCalledWith('test', 1, 25);
        });

        it('should use custom page and pageSize when provided', () => {
            const mockApiResponse: ArticleSearchResponseDto = {
                items: [],
                total: 0,
                page: 2,
                pageSize: 50,
                totalPages: 0,
            };
            articleApiService.searchArticles.mockReturnValue(of(mockApiResponse));

            spectator.service.searchArticles({ query: 'test', page: 2, pageSize: 50 }).subscribe();

            expect(articleApiService.searchArticles).toHaveBeenCalledWith('test', 2, 50);
        });

        it('should map API response to frontend model', done => {
            const mockApiResponse: ArticleSearchResponseDto = {
                items: [
                    { id: 1, title: 'Article 1' },
                    { id: 2, title: 'Article 2' },
                ],
                total: 100,
                page: 1,
                pageSize: 25,
                totalPages: 4,
            };
            articleApiService.searchArticles.mockReturnValue(of(mockApiResponse));

            spectator.service.searchArticles({ query: 'test' }).subscribe(result => {
                expect(result).toEqual({
                    items: [
                        { id: 1, title: 'Article 1' },
                        { id: 2, title: 'Article 2' },
                    ],
                    total: 100,
                    page: 1,
                    pageSize: 25,
                    totalPages: 4,
                });
                done();
            });
        });

        it('should handle empty results', done => {
            const mockApiResponse: ArticleSearchResponseDto = {
                items: [],
                total: 0,
                page: 1,
                pageSize: 25,
                totalPages: 0,
            };
            articleApiService.searchArticles.mockReturnValue(of(mockApiResponse));

            spectator.service.searchArticles({ query: 'nonexistent' }).subscribe(result => {
                expect(result.items).toHaveLength(0);
                expect(result.total).toBe(0);
                done();
            });
        });
    });

    describe('getCounts', () => {
        it('maps the counts of the article tabs', done => {
            articleApiService.getCounts.mockReturnValue(of({ news: 3, forum: 1 }));

            spectator.service.getCounts(42).subscribe(result => {
                expect(articleApiService.getCounts).toHaveBeenCalledWith(42);
                expect(result).toEqual({ news: 3, forum: 1 });
                done();
            });
        });
    });

    describe('getLinkedHere', () => {
        it('should call articleApiService.getLinkedHere with defaults when only title is provided', () => {
            const mockApiResponse: ArticleLinkedHereResponseDto = {
                items: [],
                total: 0,
                page: 1,
                pageSize: 25,
                totalPages: 0,
            };
            articleApiService.getLinkedHere.mockReturnValue(of(mockApiResponse));

            spectator.service.getLinkedHere({ title: 'Target' }).subscribe();

            expect(articleApiService.getLinkedHere).toHaveBeenCalledWith('Target', '', 1, 25);
        });

        it('should map DTO to domain model preserving highlightedTitle', done => {
            const mockApiResponse: ArticleLinkedHereResponseDto = {
                items: [
                    { id: 1, title: 'Article A', highlightedTitle: '<mark>Art</mark>icle A' },
                    { id: 2, title: 'Article B' },
                ],
                total: 2,
                page: 1,
                pageSize: 25,
                totalPages: 1,
            };
            articleApiService.getLinkedHere.mockReturnValue(of(mockApiResponse));

            spectator.service.getLinkedHere({ title: 'Target', query: 'Art' }).subscribe(result => {
                expect(result).toEqual({
                    items: [
                        { id: 1, title: 'Article A', highlightedTitle: '<mark>Art</mark>icle A' },
                        { id: 2, title: 'Article B', highlightedTitle: undefined },
                    ],
                    total: 2,
                    page: 1,
                    pageSize: 25,
                    totalPages: 1,
                });
                done();
            });
        });
    });

    describe('saveArticleVersion', () => {
        const mockSaveResponse: SaveArticleVersionResponseDto = {
            articleId: 123,
            versionId: 999,
            title: 'Test Article',
            content: 'Updated content',
            author: 'Test Author',
            date: '2024-03-15T12:00:00+00:00',
            approved: 0,
        };

        it('should call articleApiService.saveArticleVersion with correct request', () => {
            articleApiService.saveArticleVersion.mockReturnValue(of(mockSaveResponse));

            spectator.service
                .saveArticleVersion({
                    versionId: 456,
                    content: 'New content',
                    info: 'Updated description',
                })
                .subscribe();

            expect(articleApiService.saveArticleVersion).toHaveBeenCalledWith(
                {
                    versionId: 456,
                    content: 'New content',
                    info: 'Updated description',
                },
                'articles',
            );
        });

        it('should map API response to frontend model', done => {
            articleApiService.saveArticleVersion.mockReturnValue(of(mockSaveResponse));

            spectator.service
                .saveArticleVersion({
                    versionId: 456,
                    content: 'New content',
                })
                .subscribe(result => {
                    expect(result.articleId).toBe(123);
                    expect(result.versionId).toBe(999);
                    expect(result.title).toBe('Test Article');
                    expect(result.author).toBe('Test Author');
                    expect(result.approved).toBe(0);
                    done();
                });
        });

        it('should convert date string to Date object', done => {
            articleApiService.saveArticleVersion.mockReturnValue(of(mockSaveResponse));

            spectator.service
                .saveArticleVersion({
                    versionId: 456,
                    content: 'New content',
                })
                .subscribe(result => {
                    expect(result.date).toBeInstanceOf(Date);
                    expect(result.date.toISOString()).toBe('2024-03-15T12:00:00.000Z');
                    done();
                });
        });

        it('should handle approved=1 for moderators', done => {
            const moderatorResponse: SaveArticleVersionResponseDto = {
                ...mockSaveResponse,
                approved: 1,
            };
            articleApiService.saveArticleVersion.mockReturnValue(of(moderatorResponse));

            spectator.service
                .saveArticleVersion({
                    versionId: 456,
                    content: 'New content',
                })
                .subscribe(result => {
                    expect(result.approved).toBe(1);
                    done();
                });
        });

        it('should work without optional info field', () => {
            articleApiService.saveArticleVersion.mockReturnValue(of(mockSaveResponse));

            spectator.service
                .saveArticleVersion({
                    versionId: 456,
                    content: 'New content',
                })
                .subscribe();

            expect(articleApiService.saveArticleVersion).toHaveBeenCalledWith(
                {
                    versionId: 456,
                    content: 'New content',
                },
                'articles',
            );
        });
    });

    describe('moderateVersion', () => {
        const mockModerationResponse: ModerationResponseDto = {
            versionId: 200,
            articleId: 1,
            approved: 1,
            comment: 'Looks good',
        };

        it('should call articleApiService.moderateVersion with correct params', () => {
            articleApiService.moderateVersion.mockReturnValue(of(mockModerationResponse));

            spectator.service.moderateVersion(200, ApprovalStatus.Approved, 'Looks good').subscribe();

            expect(articleApiService.moderateVersion).toHaveBeenCalledWith(
                {
                    versionId: 200,
                    approved: ApprovalStatus.Approved,
                    comment: 'Looks good',
                },
                'articles',
            );
        });

        it('should invalidate the counts once the version is moderated', () => {
            const invalidated = jest.fn();
            spectator.inject(CountsInvalidationService).invalidated$.subscribe(invalidated);
            articleApiService.moderateVersion.mockReturnValue(of(mockModerationResponse));

            spectator.service.moderateVersion(200, ApprovalStatus.Approved).subscribe();

            expect(invalidated).toHaveBeenCalledTimes(1);
        });

        it('should leave the counts alone when moderation fails', () => {
            const invalidated = jest.fn();
            spectator.inject(CountsInvalidationService).invalidated$.subscribe(invalidated);
            articleApiService.moderateVersion.mockReturnValue(throwError(() => new Error('offline')));

            spectator.service.moderateVersion(200, ApprovalStatus.Approved).subscribe({ error: () => undefined });

            expect(invalidated).not.toHaveBeenCalled();
        });

        it('should map DTO to ModerationResult', done => {
            articleApiService.moderateVersion.mockReturnValue(of(mockModerationResponse));

            spectator.service.moderateVersion(200, ApprovalStatus.Approved, 'Looks good').subscribe(result => {
                expect(result.versionId).toBe(200);
                expect(result.articleId).toBe(1);
                expect(result.approved).toBe(ApprovalStatus.Approved);
                expect(result.comment).toBe('Looks good');
                done();
            });
        });

        it('should pass empty comment by default', () => {
            articleApiService.moderateVersion.mockReturnValue(of(mockModerationResponse));

            spectator.service.moderateVersion(200, ApprovalStatus.Rejected).subscribe();

            expect(articleApiService.moderateVersion).toHaveBeenCalledWith(
                {
                    versionId: 200,
                    approved: ApprovalStatus.Rejected,
                    comment: '',
                },
                'articles',
            );
        });
    });

    describe('getVersionPairs', () => {
        const mockVersionPairsResponse: VersionPairsResponseDto = {
            current: {
                articleId: 1,
                versionId: 10,
                content: 'Current content',
                author: 'Author A',
                date: '2025-03-10T12:00:00+00:00',
                title: 'Test Article',
                info: 'Updated intro',
                approved: 1,
                comment: 'Moderation note',
            },
            previous: {
                articleId: 1,
                versionId: 9,
                content: 'Previous content',
                author: 'Author B',
                date: '2025-03-09T10:00:00+00:00',
                title: 'Test Article',
                info: 'Initial version',
                approved: 1,
            },
        };

        it('should call articleApiService.getVersionPairs with version1', () => {
            articleApiService.getVersionPairs.mockReturnValue(of(mockVersionPairsResponse));

            spectator.service.getVersionPairs(10).subscribe();

            expect(articleApiService.getVersionPairs).toHaveBeenCalledWith(10, undefined, 'articles');
        });

        it('should call articleApiService.getVersionPairs with both versions', () => {
            articleApiService.getVersionPairs.mockReturnValue(of(mockVersionPairsResponse));

            spectator.service.getVersionPairs(10, 9).subscribe();

            expect(articleApiService.getVersionPairs).toHaveBeenCalledWith(10, 9, 'articles');
        });

        it('should convert date strings to Date objects', done => {
            articleApiService.getVersionPairs.mockReturnValue(of(mockVersionPairsResponse));

            spectator.service.getVersionPairs(10).subscribe(result => {
                expect(result.current.date).toBeInstanceOf(Date);
                expect(result.previous.date).toBeInstanceOf(Date);
                expect(result.current.date.toISOString()).toBe('2025-03-10T12:00:00.000Z');
                expect(result.previous.date.toISOString()).toBe('2025-03-09T10:00:00.000Z');
                done();
            });
        });

        it('should map all fields correctly', done => {
            articleApiService.getVersionPairs.mockReturnValue(of(mockVersionPairsResponse));

            spectator.service.getVersionPairs(10).subscribe(result => {
                expect(result.current.versionId).toBe(10);
                expect(result.current.content).toBe('Current content');
                expect(result.current.author).toBe('Author A');
                expect(result.current.title).toBe('Test Article');
                expect(result.current.info).toBe('Updated intro');
                expect(result.previous.versionId).toBe(9);
                expect(result.previous.content).toBe('Previous content');
                done();
            });
        });

        it('should map comment field when present', done => {
            articleApiService.getVersionPairs.mockReturnValue(of(mockVersionPairsResponse));

            spectator.service.getVersionPairs(10).subscribe(result => {
                expect(result.current.comment).toBe('Moderation note');
                expect(result.previous.comment).toBe('');
                done();
            });
        });
    });

    describe('renameArticle', () => {
        const mockRenameResponse: RenameArticleResponseDto = {
            articleId: 123,
            title: 'New Title',
            oldTitle: 'Old Title',
        };

        it('should call articleApiService.renameArticle with correct params', () => {
            articleApiService.renameArticle.mockReturnValue(of(mockRenameResponse));

            spectator.service.renameArticle(123, 'New Title').subscribe();

            expect(articleApiService.renameArticle).toHaveBeenCalledWith(123, 'New Title');
        });

        it('should map DTO to RenameArticleResponse (without oldTitle)', done => {
            articleApiService.renameArticle.mockReturnValue(of(mockRenameResponse));

            spectator.service.renameArticle(123, 'New Title').subscribe(result => {
                expect(result).toEqual({ articleId: 123, title: 'New Title' });
                done();
            });
        });

        it('should emit on renamed$ when rename succeeds', done => {
            articleApiService.renameArticle.mockReturnValue(of(mockRenameResponse));

            spectator.service.renamed$.subscribe(event => {
                expect(event).toEqual({ articleId: 123, title: 'New Title' });
                done();
            });

            spectator.service.renameArticle(123, 'New Title').subscribe();
        });

        it('should not emit on renamed$ when rename fails', () => {
            articleApiService.renameArticle.mockReturnValue(throwError(() => new Error('boom')));
            const events: unknown[] = [];
            spectator.service.renamed$.subscribe(e => events.push(e));

            spectator.service.renameArticle(123, 'New Title').subscribe({ error: () => undefined });

            expect(events).toEqual([]);
        });
    });

    describe('previewArticle', () => {
        const mockPreviewResponse: ArticlePreviewResponseDto = {
            content: '<p>Formatted with <a href="/articles/8">link</a></p>',
        };

        it('should call articleApiService.previewArticle with correct params', () => {
            articleApiService.previewArticle.mockReturnValue(of(mockPreviewResponse));

            spectator.service.previewArticle('wiki content', 42).subscribe();

            expect(articleApiService.previewArticle).toHaveBeenCalledWith(
                { content: 'wiki content', articleId: 42 },
                'articles',
            );
        });

        it('should return formatted HTML string', done => {
            articleApiService.previewArticle.mockReturnValue(of(mockPreviewResponse));

            spectator.service.previewArticle('wiki content', 42).subscribe(result => {
                expect(typeof result).toBe('string');
                done();
            });
        });
    });

    describe('hasNewerVersion', () => {
        /** The history answers one status at a time: the newest version in it, if there is one. */
        const answerNewest = (newest: { readonly approved?: number; readonly pending?: number }): void => {
            articleApiService.getArticlesHistory.mockImplementation(({ approved } = {}) => {
                const versionId = approved === ApprovalStatus.Approved ? newest.approved : newest.pending;
                const items = versionId === undefined ? [] : [{ versionId } as ArticleHistoryItemDto];
                return of({ items, total: items.length, page: 1, pageSize: 1, totalPages: items.length });
            });
        };

        it.each([
            ['a newer approved version', { approved: 11 }, true],
            ['a newer version waiting for a moderator', { approved: 10, pending: 12 }, true],
            ['only itself as the approved one', { approved: 10 }, false],
            ['only itself as the pending one', { approved: 8, pending: 10 }, false],
            ['no approved or pending version', {}, false],
        ])('should answer for a page with %s', (_case, newest, expected) => {
            answerNewest(newest);
            let result: boolean | undefined;

            spectator.service.hasNewerVersion(10, 42).subscribe(answer => (result = answer));

            expect(result).toBe(expected);
        });

        it('should ask for one version of the page in each status, without an error toast', () => {
            answerNewest({});

            spectator.service.hasNewerVersion(10, 42, 'news').subscribe();

            const calls = articleApiService.getArticlesHistory.mock.calls;
            expect(calls.map(([request, kind]) => [request, kind])).toEqual([
                [{ articleId: 42, approved: ApprovalStatus.Approved, pageSize: 1 }, 'news'],
                [{ articleId: 42, approved: ApprovalStatus.Pending, pageSize: 1 }, 'news'],
            ]);
            expect(calls.every(([, , context]) => context?.get(SKIP_ERROR_NOTIFICATION))).toBe(true);
        });
    });

    describe('getArticlesHistory', () => {
        const mockApiResponse: ArticleHistoryResponseDto = {
            items: [
                {
                    versionId: 1,
                    articleId: 100,
                    title: 'Test Article',
                    author: 'Author',
                    date: '2025-01-15T14:30:00+00:00',
                    approved: 1,
                    new: false,
                    info: 'some info',
                    comment: 'some comment',
                },
                {
                    versionId: 2,
                    articleId: 200,
                    title: 'New Article',
                    author: 'Author 2',
                    date: '2025-01-14T10:00:00+00:00',
                    approved: 0,
                    new: true,
                    info: '',
                    comment: '',
                },
            ],
            total: 50,
            page: 1,
            pageSize: 25,
            totalPages: 2,
        };

        it('should call articleApiService.getArticlesHistory with default params', () => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticlesHistory({ page: 1 }).subscribe();

            expect(articleApiService.getArticlesHistory).toHaveBeenCalledWith({ page: 1 }, 'articles');
        });

        it('should pass custom params to API service', () => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            const params = {
                page: 2,
                pageSize: 50,
                approved: 0 as const,
                author: 'testuser',
            };
            spectator.service.getArticlesHistory(params).subscribe();

            expect(articleApiService.getArticlesHistory).toHaveBeenCalledWith(params, 'articles');
        });

        it('should map API response to frontend model', done => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                expect(result.total).toBe(50);
                expect(result.page).toBe(1);
                expect(result.pageSize).toBe(25);
                expect(result.totalPages).toBe(2);
                expect(result.items).toHaveLength(2);
                done();
            });
        });

        it('should convert date strings to Date objects', done => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                expect(result.items[0].date).toBeInstanceOf(Date);
                expect(result.items[0].date.toISOString()).toBe('2025-01-15T14:30:00.000Z');
                done();
            });
        });

        it('should map "new" field to "isNew"', done => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                expect(result.items[0].isNew).toBe(false);
                expect(result.items[1].isNew).toBe(true);
                done();
            });
        });

        it('should preserve approval status values', done => {
            articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

            spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                expect(result.items[0].approved).toBe(1);
                expect(result.items[1].approved).toBe(0);
                done();
            });
        });

        describe('edit size', () => {
            const responseWith = (sizes: Partial<ArticleHistoryItemDto>): ArticleHistoryResponseDto => ({
                ...mockApiResponse,
                items: [{ ...mockApiResponse.items[1], ...sizes }],
            });

            it('maps the characters added and removed into the edit size', done => {
                articleApiService.getArticlesHistory.mockReturnValue(
                    of(responseWith({ addedChars: 1840, removedChars: 112 })),
                );

                spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                    expect(result.items[0].editSize).toEqual({ added: 1840, removed: 112 });
                    done();
                });
            });

            it('keeps an edit that changed nothing as zeros', done => {
                articleApiService.getArticlesHistory.mockReturnValue(
                    of(responseWith({ addedChars: 0, removedChars: 0 })),
                );

                spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                    expect(result.items[0].editSize).toEqual({ added: 0, removed: 0 });
                    done();
                });
            });

            it('leaves the edit size out when the API sends neither number', done => {
                articleApiService.getArticlesHistory.mockReturnValue(of(mockApiResponse));

                spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                    expect(result.items[0].editSize).toBeUndefined();
                    expect(result.items[1].editSize).toBeUndefined();
                    done();
                });
            });

            it('leaves the edit size out when the API sends only one number', done => {
                articleApiService.getArticlesHistory.mockReturnValue(of(responseWith({ addedChars: 5 })));

                spectator.service.getArticlesHistory({ page: 1 }).subscribe(result => {
                    expect(result.items[0].editSize).toBeUndefined();
                    done();
                });
            });
        });
    });
    describe('findArticleByTitle', () => {
        it('should map a found response', done => {
            articleApiService.findArticleByTitle.mockReturnValue(of({ found: true, articleId: 42 }));

            spectator.service.findArticleByTitle('ВИФСАИДА').subscribe(result => {
                expect(articleApiService.findArticleByTitle).toHaveBeenCalledWith('ВИФСАИДА');
                expect(result).toEqual({ found: true, articleId: 42 });
                done();
            });
        });

        it('should map a not-found response with permissions', done => {
            articleApiService.findArticleByTitle.mockReturnValue(
                of({ found: false, canCreate: false, reason: 'Недостаточно прав' }),
            );

            spectator.service.findArticleByTitle('НОВАЯ').subscribe(result => {
                expect(result).toEqual({ found: false, canCreate: false, reason: 'Недостаточно прав' });
                done();
            });
        });

        it('should default canCreate to false when omitted', done => {
            articleApiService.findArticleByTitle.mockReturnValue(of({ found: false }));

            spectator.service.findArticleByTitle('НОВАЯ').subscribe(result => {
                expect(result).toEqual({ found: false, canCreate: false, reason: undefined });
                done();
            });
        });

        it('should error on a found response without an articleId', done => {
            // Contract violation — must not be silently treated as "missing".
            articleApiService.findArticleByTitle.mockReturnValue(of({ found: true }));

            spectator.service.findArticleByTitle('ВИФСАИДА').subscribe({
                next: () => {
                    done.fail('expected an error');
                },
                error: () => {
                    done();
                },
            });
        });
    });

    describe('checkEdit', () => {
        it('passes the kind and the version on and answers an allowed check', done => {
            articleApiService.checkEdit.mockReturnValue(of({ allowed: true }));

            spectator.service.checkEdit('news', 70).subscribe(result => {
                expect(articleApiService.checkEdit).toHaveBeenCalledWith('news', 70);
                expect(result).toEqual({ allowed: true });
                done();
            });
        });

        it('carries the reason of a refusal', done => {
            articleApiService.checkEdit.mockReturnValue(of({ allowed: false, reason: 'Лимит исчерпан' }));

            spectator.service.checkEdit('articles', 5).subscribe(result => {
                expect(result).toEqual({ allowed: false, reason: 'Лимит исчерпан' });
                done();
            });
        });

        it('gives a refusal without a reason a generic one', done => {
            articleApiService.checkEdit.mockReturnValue(of({ allowed: false }));

            spectator.service.checkEdit('articles').subscribe(result => {
                expect(result).toEqual({ allowed: false, reason: 'Редактирование недоступно' });
                done();
            });
        });
    });

    describe('createArticle', () => {
        const mockCreateResponse = {
            articleId: 555,
            versionId: 777,
            title: 'НОВАЯ СТАТЬЯ',
            author: 'Author',
            date: '2024-03-15T12:00:00+00:00',
            approved: 0 as const,
        };

        it('should pass the request through to the API service', () => {
            articleApiService.createArticle.mockReturnValue(of(mockCreateResponse));

            spectator.service.createArticle({ title: 'НОВАЯ СТАТЬЯ', content: 'Текст' }).subscribe();

            expect(articleApiService.createArticle).toHaveBeenCalledWith({
                title: 'НОВАЯ СТАТЬЯ',
                content: 'Текст',
            });
        });

        it('should map the create response without content', done => {
            articleApiService.createArticle.mockReturnValue(of(mockCreateResponse));

            spectator.service.createArticle({ title: 'НОВАЯ СТАТЬЯ', content: 'Текст' }).subscribe(result => {
                expect(result).toEqual({
                    articleId: 555,
                    versionId: 777,
                    title: 'НОВАЯ СТАТЬЯ',
                    author: 'Author',
                    date: new Date('2024-03-15T12:00:00+00:00'),
                    approved: 0,
                });
                done();
            });
        });
    });

    describe('news pages', () => {
        const newsDto: ArticleVersionDto = {
            articleId: 7,
            versionId: 70,
            title: 'Новость',
            content: '<p>Текст</p>',
            author: 'Автор',
            date: '2026-11-05T10:00:00+00:00',
            redirect: 0,
            approved: 1,
            new: false,
            info: '',
            comment: '',
            topics: [3],
            newsDate: '2026-11-04',
        };

        it('reads a news item through the news endpoints', () => {
            articleApiService.getArticle.mockReturnValue(of(newsDto));

            spectator.service.getArticle(7, 'news').subscribe();

            expect(articleApiService.getArticle).toHaveBeenCalledWith(7, 'news');
        });

        it('reads a news version through the news endpoints', () => {
            articleApiService.getVersionShow.mockReturnValue(of(newsDto));

            spectator.service.getVersionShow(70, 'news').subscribe();

            expect(articleApiService.getVersionShow).toHaveBeenCalledWith(70, 'news');
        });

        it('maps the news date as a local calendar day', done => {
            articleApiService.getArticle.mockReturnValue(of(newsDto));

            spectator.service.getArticle(7, 'news').subscribe(result => {
                expect(result.newsDate).toEqual(new Date(2026, 10, 4));
                done();
            });
        });

        it('leaves the news date out when the news item has none', done => {
            // The backend sends `null` for a news item without a date.
            articleApiService.getArticle.mockReturnValue(of({ ...newsDto, newsDate: null }));

            spectator.service.getArticle(7, 'news').subscribe(result => {
                expect(result.newsDate).toBeUndefined();
                done();
            });
        });

        it('reads the news history through the news endpoints', () => {
            articleApiService.getArticlesHistory.mockReturnValue(
                of({ items: [], total: 0, page: 1, pageSize: 25, totalPages: 0 }),
            );

            spectator.service.getArticlesHistory({ articleId: 7 }, 'news').subscribe();

            expect(articleApiService.getArticlesHistory).toHaveBeenCalledWith({ articleId: 7 }, 'news');
        });

        it('reads a news version for editing through the news endpoints', () => {
            articleApiService.getArticleVersion.mockReturnValue(of(newsDto));

            spectator.service.getArticleVersion(70, 'news').subscribe();

            expect(articleApiService.getArticleVersion).toHaveBeenCalledWith(70, 'news');
        });

        it('saves a news version through the news endpoints', () => {
            articleApiService.saveArticleVersion.mockReturnValue(of({ ...newsDto, versionId: 71 }));

            spectator.service.saveArticleVersion({ versionId: 70, content: 'Текст' }, 'news').subscribe();

            expect(articleApiService.saveArticleVersion).toHaveBeenCalledWith(
                { versionId: 70, content: 'Текст' },
                'news',
            );
        });

        it('previews a news text through the news endpoints', () => {
            articleApiService.previewArticle.mockReturnValue(of({ content: '<p>Текст</p>' }));

            spectator.service.previewArticle('Текст', 0, 'news').subscribe();

            expect(articleApiService.previewArticle).toHaveBeenCalledWith({ content: 'Текст', articleId: 0 }, 'news');
        });

        it('moderates a news version through the news endpoints', () => {
            articleApiService.moderateVersion.mockReturnValue(of({ versionId: 70, articleId: 7, approved: 1 }));

            spectator.service.moderateVersion(70, ApprovalStatus.Approved, 'Хорошо', 'news').subscribe();

            expect(articleApiService.moderateVersion).toHaveBeenCalledWith(
                { versionId: 70, approved: ApprovalStatus.Approved, comment: 'Хорошо' },
                'news',
            );
        });

        it('reads two news versions through the news endpoints', () => {
            articleApiService.getVersionPairs.mockReturnValue(
                of({ current: {}, previous: {} } as VersionPairsResponseDto),
            );

            spectator.service.getVersionPairs(70, 69, 'news').subscribe();

            expect(articleApiService.getVersionPairs).toHaveBeenCalledWith(70, 69, 'news');
        });
    });
});
