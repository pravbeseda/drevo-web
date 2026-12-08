import { ReviewApiService } from './review-api.service';
import { ReviewService, ReviewsChange } from './review.service';
import { ReviewDto, ReviewStatus, ReviewSummaryDto } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of } from 'rxjs';

describe('ReviewService', () => {
    let spectator: SpectatorService<ReviewService>;
    let api: jest.Mocked<ReviewApiService>;

    const createService = createServiceFactory({
        service: ReviewService,
        mocks: [ReviewApiService],
    });

    beforeEach(() => {
        spectator = createService();
        api = spectator.inject(ReviewApiService);
    });

    describe('getSummary', () => {
        it('maps the summary without the wire-only status and total fields', done => {
            const dtos: ReviewSummaryDto[] = [
                { versionId: 5, status: 3, total: 4, needsMyVote: false, voters: { 3: ['Анна'] }, myVote: null },
            ];
            api.getSummary.mockReturnValue(of(dtos));

            spectator.service.getSummary('article', [5]).subscribe(result => {
                expect(api.getSummary).toHaveBeenCalledWith('article', [5]);
                expect(result).toEqual([
                    {
                        versionId: 5,
                        needsMyVote: false,
                        voters: { [ReviewStatus.Disagree]: ['Анна'] },
                    },
                ]);
                done();
            });
        });

        it('maps null myVote to undefined', done => {
            const dtos: ReviewSummaryDto[] = [
                { versionId: 6, status: null, total: 0, needsMyVote: true, voters: {}, myVote: null },
            ];
            api.getSummary.mockReturnValue(of(dtos));

            spectator.service.getSummary('news', [6]).subscribe(result => {
                expect(result[0].myVote).toBeUndefined();
                expect(result[0].voters).toEqual({});
                expect(result[0].needsMyVote).toBe(true);
                done();
            });
        });

        it('maps voters by verdict and the viewer own vote', done => {
            const dtos: ReviewSummaryDto[] = [
                {
                    versionId: 7,
                    status: 1,
                    total: 3,
                    needsMyVote: false,
                    voters: { 1: ['Иван', 'Анна'], 3: ['Борис'] },
                    myVote: 1,
                },
            ];
            api.getSummary.mockReturnValue(of(dtos));

            spectator.service.getSummary('article', [7]).subscribe(result => {
                expect(result[0].voters).toEqual({
                    [ReviewStatus.Approve]: ['Иван', 'Анна'],
                    [ReviewStatus.Disagree]: ['Борис'],
                });
                expect(result[0].myVote).toBe(ReviewStatus.Approve);
                done();
            });
        });
    });

    describe('getReviews', () => {
        it('maps status enum and parses updatedAt into a Date', done => {
            const dtos: ReviewDto[] = [
                {
                    reviewer: 'Анна',
                    status: 2,
                    statusLabel: 'Нужны правки',
                    comment: 'правка',
                    updatedAt: '2025-01-15 10:00:00',
                },
            ];
            api.getReviews.mockReturnValue(of(dtos));

            spectator.service.getReviews('article', 42).subscribe(result => {
                expect(api.getReviews).toHaveBeenCalledWith('article', 42);
                expect(result[0].status).toBe(ReviewStatus.Suggest);
                expect(result[0].comment).toBe('правка');
                expect(result[0].updatedAt).toBeInstanceOf(Date);
                done();
            });
        });
    });

    describe('setReview', () => {
        it('delegates to the API and maps the result', done => {
            api.setReview.mockReturnValue(
                of([{ reviewer: 'Иван', status: 1, statusLabel: 'Одобряю', comment: '', updatedAt: '2025-01-15' }]),
            );

            const request = { type: 'article', versionId: 5, status: 1, comment: '' } as const;
            spectator.service.setReview(request).subscribe(result => {
                expect(api.setReview).toHaveBeenCalledWith(request);
                expect(result[0].status).toBe(ReviewStatus.Approve);
                done();
            });
        });
    });

    describe('deleteReview', () => {
        it('delegates to the API and maps the result', done => {
            api.deleteReview.mockReturnValue(of([]));

            const request = { type: 'news', versionId: 9 } as const;
            spectator.service.deleteReview(request).subscribe(result => {
                expect(api.deleteReview).toHaveBeenCalledWith(request);
                expect(result).toEqual([]);
                done();
            });
        });
    });

    describe('reviewsChanged$', () => {
        let changes: ReviewsChange[];

        beforeEach(() => {
            changes = [];
            spectator.service.reviewsChanged$.subscribe(change => changes.push(change));
        });

        it('reports the reviews of a version once a vote is saved', () => {
            api.setReview.mockReturnValue(
                of([{ reviewer: 'Иван', status: 1, statusLabel: 'Одобряю', comment: '', updatedAt: '2025-01-15' }]),
            );

            spectator.service.setReview({ type: 'article', versionId: 5, status: 1, comment: '' }).subscribe();

            expect(changes).toHaveLength(1);
            expect(changes[0].type).toBe('article');
            expect(changes[0].versionId).toBe(5);
            expect(changes[0].reviews.map(review => review.reviewer)).toEqual(['Иван']);
        });

        it('reports the reviews left once one is deleted', () => {
            api.deleteReview.mockReturnValue(of([]));

            spectator.service.deleteReview({ type: 'news', versionId: 9 }).subscribe();

            expect(changes).toEqual([{ type: 'news', versionId: 9, reviews: [] }]);
        });

        it('stays silent while the reviews are only read', () => {
            api.getReviews.mockReturnValue(of([]));

            spectator.service.getReviews('article', 5).subscribe();

            expect(changes).toEqual([]);
        });
    });
});
