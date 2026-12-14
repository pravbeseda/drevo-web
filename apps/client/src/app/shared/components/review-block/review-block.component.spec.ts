import { ReviewBlockComponent } from './review-block.component';
import { UserLinkComponent } from '../user-link/user-link.component';
import { AuthService } from '../../../services/auth/auth.service';
import { ReviewService, ReviewsChange } from '../../../services/reviews/review.service';
import { HttpErrorResponse } from '@angular/common/http';
import { LoggerService } from '@drevo-web/core';
import { MockLogger, MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { ApprovalStatus, Review, ReviewStatus, User } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

const AUTHOR = 'Article Author';
const VERSION_ID = 42;

function review(overrides: Partial<Review> = {}): Review {
    return {
        reviewer: 'Reviewer One',
        status: ReviewStatus.Suggest,
        comment: 'Please fix this',
        updatedAt: new Date('2025-01-15T10:00:00Z'),
        ...overrides,
    };
}

describe('ReviewBlockComponent', () => {
    let spectator: Spectator<ReviewBlockComponent>;

    const user$ = new BehaviorSubject<User | undefined>(undefined);
    const getReviews = jest.fn();
    const setReview = jest.fn();
    const deleteReview = jest.fn();
    const confirmOpen = jest.fn();
    const reviewsChangedSubject = new Subject<ReviewsChange>();

    const createComponent = createComponentFactory({
        component: ReviewBlockComponent,
        providers: [
            mockLoggerProvider(),
            { provide: AuthService, useValue: { user$ } },
            {
                provide: ReviewService,
                useValue: { getReviews, setReview, deleteReview, reviewsChanged$: reviewsChangedSubject },
            },
            { provide: ConfirmationService, useValue: { open: confirmOpen } },
        ],
    });

    beforeEach(() => {
        jest.clearAllMocks();
        user$.next(undefined);
        getReviews.mockReturnValue(of([]));
        setReview.mockReturnValue(of([]));
        deleteReview.mockReturnValue(of([]));
        confirmOpen.mockReturnValue(of('confirm'));
    });

    function render(props: { approved?: ApprovalStatus; author?: string; collapsible?: boolean } = {}): void {
        spectator = createComponent({
            props: {
                versionId: VERSION_ID,
                author: props.author ?? AUTHOR,
                approved: props.approved ?? ApprovalStatus.Pending,
                type: 'article',
                collapsible: props.collapsible ?? false,
            },
        });
        spectator.detectChanges();
    }

    describe('when the reviews fail to load', () => {
        const failure = new HttpErrorResponse({ status: 500 });
        const logger = (): MockLogger => (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;

        it('tells a reviewer instead of offering a form that would overwrite the saved vote', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(throwError(() => failure));

            render();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeTruthy();
            expect(spectator.query('[data-testid="review-form"]')).toBeNull();
        });

        it('logs the cause', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(throwError(() => failure));

            render();

            expect(logger().error).toHaveBeenCalledWith(`Failed to load the reviews of version ${VERSION_ID}`, failure);
        });

        it('keeps the block hidden from a reader who could not vote anyway', () => {
            user$.next(createMockUser({ isReviewer: false }));
            getReviews.mockReturnValue(throwError(() => failure));

            render();

            expect(spectator.query('[data-testid="review-block"]')).toBeNull();
            expect(logger().error).toHaveBeenCalled();
        });

        it('tells a moderator who cannot vote, since the decision on the version rests on the votes', () => {
            user$.next(createMockUser({ permissions: { canModerate: true }, isReviewer: false }));
            getReviews.mockReturnValue(throwError(() => failure));

            render();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeTruthy();
            expect(spectator.query('[data-testid="review-form"]')).toBeNull();
        });

        it('keeps the block hidden from that moderator while the feature is off', () => {
            user$.next(createMockUser({ permissions: { canModerate: true }, isReviewer: false }));
            getReviews.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 404, error: { errorCode: 'FEATURE_DISABLED' } })),
            );

            render();

            expect(spectator.query('[data-testid="review-block"]')).toBeNull();
        });

        it('treats the feature being off as no reviews, with nothing to report', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 404, error: { errorCode: 'FEATURE_DISABLED' } })),
            );

            render();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeNull();
            expect(spectator.query('[data-testid="review-form"]')).toBeTruthy();
            expect(logger().error).not.toHaveBeenCalled();
        });

        it('reports any other 404, which is not the feature being off', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 404, error: { errorCode: 'NOT_FOUND' } })),
            );

            render();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeTruthy();
        });

        it('offers the form again once another version loads', async () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValueOnce(throwError(() => failure)).mockReturnValue(of([]));
            render();

            spectator.setInput('versionId', VERSION_ID + 1);
            await spectator.fixture.whenStable();
            spectator.detectChanges();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeNull();
            expect(spectator.query('[data-testid="review-form"]')).toBeTruthy();
        });
    });

    describe('when collapsible', () => {
        const toggle = (): HTMLElement | null => spectator.query('[data-testid="review-toggle"]');
        const shownComments = (): Element[] => spectator.queryAll('[data-testid="review-comment"]');
        const commentCount = (): Element | null => spectator.query('[data-testid="review-comment-count"]');

        beforeEach(() => {
            getReviews.mockReturnValue(
                of([
                    review({ reviewer: 'Пётр' }),
                    review({ reviewer: 'Анна', status: ReviewStatus.Disagree, comment: 'No source' }),
                    review({ reviewer: 'Борис', status: ReviewStatus.Approve, comment: '' }),
                ]),
            );
        });

        it('starts as its header alone, with the number of comments and the votes', () => {
            render({ collapsible: true });

            expect(toggle()).toHaveAttribute('aria-expanded', 'false');
            expect(shownComments()).toHaveLength(0);
            expect(commentCount()).toHaveText('2');
            expect(spectator.queryAll('[data-testid="review-tally-item"]')).toHaveLength(3);
        });

        it('names its header in words, since its counts are bare numbers beside icons', () => {
            render({ collapsible: true });

            expect(toggle()).toHaveAttribute(
                'aria-label',
                'Отзывы. Комментариев: 2. Одобряю: 1. Нужны правки: 1. Возражаю: 1',
            );
        });

        it('opens on a click on its header and closes on the next', () => {
            render({ collapsible: true });

            spectator.click('[data-testid="review-toggle"]');
            expect(toggle()).toHaveAttribute('aria-expanded', 'true');
            expect(shownComments()).toHaveLength(2);

            spectator.click('[data-testid="review-toggle"]');
            expect(toggle()).toHaveAttribute('aria-expanded', 'false');
            expect(shownComments()).toHaveLength(0);
        });

        it('keeps the vote form for the opened block', () => {
            user$.next(createMockUser({ isReviewer: true }));
            render({ collapsible: true });
            expect(spectator.query('[data-testid="review-form"]')).toBeNull();

            spectator.click('[data-testid="review-toggle"]');

            expect(spectator.query('[data-testid="review-form"]')).toBeTruthy();
        });

        it('shows no number while nobody has commented', () => {
            getReviews.mockReturnValue(of([review({ comment: '' })]));

            render({ collapsible: true });

            expect(commentCount()).toBeNull();
        });

        it('marks its header when the votes failed to load, which the closed block would hide', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

            render({ collapsible: true });

            expect(spectator.query('[data-testid="review-load-failed-mark"]')).toBeTruthy();
            expect(spectator.query('[data-testid="review-load-error"]')).toBeNull();
            expect(toggle()).toHaveAttribute('aria-label', 'Отзывы. Не удалось загрузить');
        });

        it('marks its header for a moderator who cannot vote as well', () => {
            user$.next(createMockUser({ permissions: { canModerate: true }, isReviewer: false }));
            getReviews.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

            render({ collapsible: true });

            expect(spectator.query('[data-testid="review-load-failed-mark"]')).toBeTruthy();
        });

        it('stays open, with no toggle and no number, where it is not asked to collapse', () => {
            render();

            expect(toggle()).toBeNull();
            expect(commentCount()).toBeNull();
            expect(shownComments()).toHaveLength(2);
        });
    });

    describe('when another block changes the reviews', () => {
        const comments = (): string[] =>
            spectator.queryAll('[data-testid="review-comment"]').map(comment => comment.textContent ?? '');

        it('shows the reviews saved for the same version', () => {
            render();

            reviewsChangedSubject.next({
                type: 'article',
                versionId: VERSION_ID,
                reviews: [review({ comment: 'Saved elsewhere' })],
            });
            spectator.detectChanges();

            expect(comments()).toHaveLength(1);
            expect(comments()[0]).toContain('Saved elsewhere');
        });

        it('ignores the reviews of another version', () => {
            render();

            reviewsChangedSubject.next({ type: 'article', versionId: VERSION_ID + 1, reviews: [review()] });
            spectator.detectChanges();

            expect(comments()).toEqual([]);
        });

        it('ignores a news version with the same id', () => {
            render();

            reviewsChangedSubject.next({ type: 'news', versionId: VERSION_ID, reviews: [review()] });
            spectator.detectChanges();

            expect(comments()).toEqual([]);
        });

        it('keeps the answer to a vote out of a version the block has moved on to', () => {
            user$.next(createMockUser({ isReviewer: true }));
            render();
            const answer = new Subject<readonly Review[]>();
            setReview.mockReturnValue(answer);
            spectator.component.form.setValue({ status: ReviewStatus.Approve, comment: 'ok' });
            spectator.component.form.markAsDirty();
            spectator.component.submit();

            spectator.setInput('versionId', VERSION_ID + 1);
            spectator.detectChanges();
            answer.next([review({ comment: 'Saved for the version left behind' })]);
            spectator.detectChanges();

            expect(comments()).toEqual([]);
        });

        it('offers the form again once the votes that failed to load arrive', () => {
            user$.next(createMockUser({ isReviewer: true }));
            getReviews.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
            render();

            reviewsChangedSubject.next({ type: 'article', versionId: VERSION_ID, reviews: [] });
            spectator.detectChanges();

            expect(spectator.query('[data-testid="review-load-error"]')).toBeNull();
            expect(spectator.query('[data-testid="review-form"]')).toBeTruthy();
        });
    });

    it('hides the block when there are no reviews and the user cannot review', () => {
        user$.next(createMockUser({ isReviewer: false }));
        render({ approved: ApprovalStatus.Approved });

        expect(spectator.query('[data-testid="review-block"]')).toBeNull();
    });

    it('shows a read-only list when reviews exist but the user cannot review', () => {
        getReviews.mockReturnValue(of([review()]));
        user$.next(createMockUser({ isReviewer: false }));
        render({ approved: ApprovalStatus.Approved });

        expect(spectator.query('[data-testid="review-block"]')).not.toBeNull();
        expect(spectator.query('[data-testid="review-comment"]')).not.toBeNull();
        expect(spectator.query('[data-testid="review-form"]')).toBeNull();
    });

    it('offers the reviewer profile from the name', () => {
        getReviews.mockReturnValue(of([review({ reviewer: 'Пётр' })]));
        user$.next(createMockUser({ isReviewer: false }));
        render({ approved: ApprovalStatus.Approved });

        expect(spectator.query(UserLinkComponent, { parentSelector: '[data-testid="review-comment"]' })?.name()).toBe(
            'Пётр',
        );
    });

    it('shows the vote form when the user can review a pending version', () => {
        user$.next(createMockUser({ isReviewer: true }));
        render({ approved: ApprovalStatus.Pending });

        expect(spectator.query('[data-testid="review-form"]')).not.toBeNull();
        expect(spectator.component.canReview()).toBe(true);
    });

    it('hides the "Одобряю" pill on the author\'s own version', () => {
        user$.next(createMockUser({ name: AUTHOR, isReviewer: true }));
        render({ approved: ApprovalStatus.Pending, author: AUTHOR });

        const labels = spectator
            .queryAll('[data-testid="review-status"] .toggle-label')
            .map(el => el.textContent?.trim());
        expect(labels.length).toBeGreaterThan(0);
        expect(labels).not.toContain('Одобряю');
        expect(spectator.component.isOwnVersion()).toBe(true);
    });

    describe('pill tones', () => {
        function toneClassOf(status: ReviewStatus): string | undefined {
            const icon = spectator.query(`[data-testid="toggle-${status}"] ui-icon`);
            return Array.from(icon?.classList ?? []).find(cssClass => cssClass.startsWith('tone-'));
        }

        it('paints the selected "Нет решения" pill with the accent tone and the rest neutral', () => {
            user$.next(createMockUser({ isReviewer: true }));
            render({ approved: ApprovalStatus.Pending });

            expect(toneClassOf(ReviewStatus.Undecided)).toBe('tone-accent');
            expect(toneClassOf(ReviewStatus.Approve)).toBe('tone-neutral');
            expect(toneClassOf(ReviewStatus.Suggest)).toBe('tone-neutral');
        });

        it('moves the verdict tone onto the newly selected pill', () => {
            user$.next(createMockUser({ isReviewer: true }));
            render({ approved: ApprovalStatus.Pending });

            spectator.component.form.controls.status.setValue(ReviewStatus.Approve);
            spectator.detectChanges();

            expect(toneClassOf(ReviewStatus.Approve)).toBe('tone-success');
            expect(toneClassOf(ReviewStatus.Undecided)).toBe('tone-neutral');
        });
    });

    describe('comment field visibility', () => {
        function clickStatus(status: ReviewStatus): void {
            spectator.click(`[data-testid="toggle-${status}"] button`);
            spectator.detectChanges();
        }

        beforeEach(() => {
            user$.next(createMockUser({ isReviewer: true }));
            render({ approved: ApprovalStatus.Pending });
        });

        it('hides the comment field and its actions by default', () => {
            expect(spectator.component.commentExpanded()).toBe(false);
            expect(spectator.query('[data-testid="review-comment-input"]')).toBeNull();
            expect(spectator.query('[data-testid="review-save"]')).toBeNull();
        });

        it('reveals the comment field when a status is selected', () => {
            clickStatus(ReviewStatus.Suggest);

            expect(spectator.component.commentExpanded()).toBe(true);
            expect(spectator.query('[data-testid="review-comment-input"]')).not.toBeNull();
            expect(spectator.query('[data-testid="review-save"]')).not.toBeNull();
        });

        it('collapses on re-click of the active status when there is nothing to save', () => {
            // First click on the already-selected status opens the field.
            clickStatus(ReviewStatus.Undecided);
            expect(spectator.component.commentExpanded()).toBe(true);

            // Re-click with no pending changes toggles it back closed.
            clickStatus(ReviewStatus.Undecided);
            expect(spectator.component.commentExpanded()).toBe(false);
            expect(spectator.query('[data-testid="review-comment-input"]')).toBeNull();
        });

        it('keeps the field open on re-click while changes are pending', () => {
            clickStatus(ReviewStatus.Approve);
            expect(spectator.component.canSave()).toBe(true);

            clickStatus(ReviewStatus.Approve);
            expect(spectator.component.commentExpanded()).toBe(true);
        });

        it('keeps the field open on re-click of a changed status awaiting its required comment', () => {
            // Suggest differs from the saved baseline but its comment is empty,
            // so the form is invalid and cannot be saved yet. The change must not
            // be collapsed away — only an unchanged status may fold back.
            clickStatus(ReviewStatus.Suggest);
            expect(spectator.component.canSave()).toBe(false);

            clickStatus(ReviewStatus.Suggest);
            expect(spectator.component.commentExpanded()).toBe(true);
            expect(spectator.query('[data-testid="review-comment-input"]')).not.toBeNull();
        });
    });

    it('requires a comment for Suggest/Disagree but not for Approve', () => {
        user$.next(createMockUser({ isReviewer: true }));
        render({ approved: ApprovalStatus.Pending });

        spectator.component.form.setValue({ status: ReviewStatus.Suggest, comment: '' });
        spectator.component.form.markAsDirty();
        expect(spectator.component.canSave()).toBe(false);

        spectator.component.form.controls.comment.setValue('Needs work');
        expect(spectator.component.canSave()).toBe(true);

        spectator.component.form.setValue({ status: ReviewStatus.Approve, comment: '' });
        expect(spectator.component.canSave()).toBe(true);
    });

    it('disables save when the status is changed away and back to the saved value', () => {
        getReviews.mockReturnValue(
            of([review({ reviewer: 'Test User', status: ReviewStatus.Approve, comment: 'looks good' })]),
        );
        user$.next(createMockUser({ name: 'Test User', isReviewer: true }));
        render({ approved: ApprovalStatus.Pending });

        // Seeded to the saved vote — nothing to save yet.
        expect(spectator.component.canSave()).toBe(false);

        spectator.component.form.controls.status.setValue(ReviewStatus.Suggest);
        expect(spectator.component.canSave()).toBe(true);

        // Return to the saved status: values match the baseline again.
        spectator.component.form.controls.status.setValue(ReviewStatus.Approve);
        expect(spectator.component.canSave()).toBe(false);
    });

    it('submits the vote via ReviewService.setReview', () => {
        user$.next(createMockUser({ isReviewer: true }));
        render({ approved: ApprovalStatus.Pending });

        spectator.component.onStatusClick({ value: ReviewStatus.Approve, changed: true });
        spectator.component.form.setValue({ status: ReviewStatus.Approve, comment: ' ok ' });
        spectator.component.form.markAsDirty();
        expect(spectator.component.commentExpanded()).toBe(true);

        spectator.component.submit();

        expect(setReview).toHaveBeenCalledWith({
            type: 'article',
            versionId: VERSION_ID,
            status: ReviewStatus.Approve,
            comment: 'ok',
        });
        // The comment field folds back to its hidden default after saving.
        expect(spectator.component.commentExpanded()).toBe(false);
    });

    it('deletes a review through confirmation and ReviewService.deleteReview', () => {
        const target = review({ reviewer: 'Reviewer One' });
        getReviews.mockReturnValue(of([target]));
        user$.next(createMockUser({ permissions: { canModerate: true }, isReviewer: false }));
        render({ approved: ApprovalStatus.Approved });

        spectator.component.deleteReview(target);

        expect(confirmOpen).toHaveBeenCalled();
        expect(deleteReview).toHaveBeenCalledWith({
            type: 'article',
            versionId: VERSION_ID,
            reviewer: 'Reviewer One',
        });
    });

    it('does not delete when confirmation is dismissed', () => {
        confirmOpen.mockReturnValue(of('cancel'));
        const target = review();
        getReviews.mockReturnValue(of([target]));
        user$.next(createMockUser({ permissions: { canModerate: true } }));
        render({ approved: ApprovalStatus.Approved });

        spectator.component.deleteReview(target);

        expect(deleteReview).not.toHaveBeenCalled();
    });

    describe('canDelete', () => {
        it('allows a moderator to delete any review', () => {
            user$.next(createMockUser({ name: 'Mod', permissions: { canModerate: true } }));
            render({ approved: ApprovalStatus.Approved });

            expect(spectator.component.canDelete(review({ reviewer: 'Someone' }))).toBe(true);
        });

        it('allows self-delete only on a pending version', () => {
            user$.next(createMockUser({ name: 'Me', isReviewer: true }));
            render({ approved: ApprovalStatus.Pending });

            expect(spectator.component.canDelete(review({ reviewer: 'Me' }))).toBe(true);
            expect(spectator.component.canDelete(review({ reviewer: 'Other' }))).toBe(false);
        });
    });

    it('clears the comment and reflects clearability via canClear', () => {
        user$.next(createMockUser({ isReviewer: true }));
        render({ approved: ApprovalStatus.Pending });

        spectator.component.form.controls.comment.setValue('something');
        expect(spectator.component.canClear()).toBe(true);

        spectator.component.clearComment();

        expect(spectator.component.form.controls.comment.value).toBe('');
        expect(spectator.component.canClear()).toBe(false);
    });

    it('renders a comment URL as a safe external link', () => {
        getReviews.mockReturnValue(of([review({ comment: 'см. https://example.com' })]));
        user$.next(createMockUser({ isReviewer: false }));
        render({ approved: ApprovalStatus.Approved });

        const link = spectator.query('[data-testid="review-comment"] a');
        expect(link).not.toBeNull();
        expect(link?.getAttribute('href')).toBe('https://example.com');
        expect(link?.getAttribute('target')).toBe('_blank');
        expect(link?.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    });
});
