import { AuthService } from '../../../services/auth/auth.service';
import { ReviewService } from '../../../services/reviews/review.service';
import { UserLinkComponent } from '../user-link/user-link.component';
import { CommentSegment, linkifyComment } from './comment-linkify';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { LoggerService, readApiErrorBody } from '@drevo-web/core';
import {
    ApprovalStatus,
    REVIEW_COMMENT_REQUIRED_STATUSES,
    REVIEW_STATUS_CLASS,
    REVIEW_STATUS_ICONS,
    REVIEW_STATUS_LABELS,
    REVIEW_TALLY_STATUSES,
    Review,
    ReviewStatus,
    ReviewStatusClass,
    ReviewTarget,
} from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { ButtonToggleClick, ButtonToggleGroupComponent, ButtonToggleOption } from '@drevo-web/ui/button-toggle-group';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { FormatDatePipe } from '@drevo-web/ui/format-date';
import { IconComponent, IconTone } from '@drevo-web/ui/icon';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { TextInputComponent } from '@drevo-web/ui/text-input';
import { filter, of, switchMap, tap } from 'rxjs';
import { catchError } from 'rxjs/operators';

/** A status pill descriptor for the vote form / tally header. */
interface StatusOption {
    readonly status: ReviewStatus;
    readonly label: string;
    readonly icon: string;
    readonly cssClass: ReviewStatusClass;
}

/** A review with a non-empty comment, pre-split for declarative rendering. */
interface CommentItem {
    readonly review: Review;
    readonly icon: string;
    readonly cssClass: ReviewStatusClass;
    readonly segments: readonly CommentSegment[];
    readonly canDelete: boolean;
}

/** A header tally entry: a verdict status with the names that cast it. */
interface TallyItem {
    readonly status: ReviewStatus;
    readonly label: string;
    readonly icon: string;
    readonly cssClass: ReviewStatusClass;
    readonly voters: readonly string[];
}

const ALL_STATUSES: readonly ReviewStatus[] = [
    ReviewStatus.Undecided,
    ReviewStatus.Approve,
    ReviewStatus.Suggest,
    ReviewStatus.Disagree,
];

const STATUS_OPTIONS: readonly StatusOption[] = ALL_STATUSES.map(status => ({
    status,
    label: REVIEW_STATUS_LABELS[status],
    icon: REVIEW_STATUS_ICONS[status],
    cssClass: REVIEW_STATUS_CLASS[status],
}));

const FEATURE_DISABLED_ERROR_CODE = 'FEATURE_DISABLED';

function isFeatureDisabled(error: unknown): boolean {
    return error instanceof HttpErrorResponse && readApiErrorBody(error)?.errorCode === FEATURE_DISABLED_ERROR_CODE;
}

/** Comment is required for Suggest/Disagree (form-group validator). */
function commentRequiredValidator(control: AbstractControl): ValidationErrors | null {
    const status = control.get('status')?.value as ReviewStatus | undefined;
    const comment = ((control.get('comment')?.value as string | undefined) ?? '').trim();
    if (status !== undefined && REVIEW_COMMENT_REQUIRED_STATUSES.includes(status) && comment.length === 0) {
        return { commentRequired: true };
    }
    // Angular's ValidatorFn contract requires null (not undefined) for "valid".
    // eslint-disable-next-line no-null/no-null
    return null;
}

/**
 * People's review (premoderation) block: votes list + tally header + vote form
 * with delete. Reusable across the version view, the diff page and the moderation
 * sheet — it loads its own reviews and composes all visibility/permission rules on
 * the client (the backend stays the authoritative validator on set/delete).
 */
@Component({
    selector: 'app-review-block',
    imports: [
        NgTemplateOutlet,
        ReactiveFormsModule,
        IconComponent,
        IconButtonComponent,
        ButtonComponent,
        ButtonToggleGroupComponent,
        FormatDatePipe,
        TextInputComponent,
        UserLinkComponent,
    ],
    templateUrl: './review-block.component.html',
    styleUrl: './review-block.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewBlockComponent {
    readonly versionId = input.required<number>();
    readonly author = input.required<string>();
    readonly approved = input.required<ApprovalStatus>();
    readonly type = input<ReviewTarget>('article');
    /** Starts as its header alone and opens on a click on it: for a place where the reviews are not the main thing. */
    readonly collapsible = input<boolean>(false);

    private readonly reviewService = inject(ReviewService);
    private readonly authService = inject(AuthService);
    private readonly confirmation = inject(ConfirmationService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly logger = inject(LoggerService).withContext('ReviewBlock');

    private readonly currentUser = toSignal(this.authService.user$);

    /** Loaded votes: reseeded on version change, replaced when the service announces a saved or deleted vote. */
    private readonly _reviews = signal<readonly Review[]>([]);

    /** The votes are unknown, so the form must not offer to overwrite the reviewer's saved one. */
    private readonly _loadFailed = signal(false);
    readonly loadFailed = this._loadFailed.asReadonly();

    /**
     * Whether the comment field and its action buttons are shown. Hidden on
     * open (legacy parity): the reviewer picks a status first, which reveals the
     * field. Re-clicking the active status collapses it again, but only while
     * the form still matches the saved vote (no unsaved changes).
     */
    private readonly _commentExpanded = signal(false);
    readonly commentExpanded = this._commentExpanded.asReadonly();

    private readonly _opened = signal(false);
    readonly isOpen = computed(() => !this.collapsible() || this._opened());

    private readonly statusOptions = STATUS_OPTIONS;

    readonly form = new FormGroup(
        {
            status: new FormControl<ReviewStatus>(ReviewStatus.Undecided, { nonNullable: true }),
            comment: new FormControl<string>('', { nonNullable: true }),
        },
        { validators: commentRequiredValidator },
    );

    private readonly userName = computed(() => this.currentUser()?.name);
    private readonly isModerator = computed(() => this.currentUser()?.permissions.canModerate ?? false);

    readonly isOwnVersion = computed(() => {
        const name = this.userName();
        return name !== undefined && name.length > 0 && this.author() === name;
    });
    readonly versionPending = computed(() => this.approved() === ApprovalStatus.Pending);
    readonly canReview = computed(() => (this.currentUser()?.isReviewer ?? false) && this.versionPending());

    // Reviewer identity is keyed on display name (not id): the DTO only carries
    // `reviewer` as a name, mirroring the legacy backend. The backend stays the
    // authoritative validator on set/delete, so this is a display heuristic only.
    private readonly myReview = computed(() => {
        const name = this.userName();
        return name === undefined ? undefined : this._reviews().find(review => review.reviewer === name);
    });

    /** Pills shown in the form: hide "Одобряю" on the author's own version. */
    readonly formOptions = computed(() =>
        this.isOwnVersion()
            ? this.statusOptions.filter(option => option.status !== ReviewStatus.Approve)
            : this.statusOptions,
    );

    /** Form pills mapped to the generic `ui-button-toggle-group` option shape. */
    readonly toggleOptions = computed<readonly ButtonToggleOption[]>(() => {
        const selected = this.selectedStatus();
        return this.formOptions().map(option => ({
            value: option.status,
            label: option.label,
            icon: option.icon,
            tone: this.pillTone(option, selected),
            iconFilled: true,
        }));
    });

    readonly tally = computed<readonly TallyItem[]>(() => {
        const reviews = this._reviews();
        return REVIEW_TALLY_STATUSES.map(status => ({
            status,
            label: REVIEW_STATUS_LABELS[status],
            icon: REVIEW_STATUS_ICONS[status],
            cssClass: REVIEW_STATUS_CLASS[status],
            voters: reviews.filter(review => review.status === status).map(review => review.reviewer),
        })).filter(item => item.voters.length > 0);
    });

    readonly commentItems = computed<readonly CommentItem[]>(() =>
        this._reviews()
            .filter(review => review.comment.length > 0)
            .map(review => ({
                review,
                icon: REVIEW_STATUS_ICONS[review.status],
                cssClass: REVIEW_STATUS_CLASS[review.status],
                segments: linkifyComment(review.comment),
                canDelete: this.canDelete(review),
            })),
    );

    // A moderator decides on the votes, so one who cannot vote is still told when they failed to load.
    readonly showBlock = computed(
        () => this._reviews().length > 0 || this.canReview() || (this._loadFailed() && this.isModerator()),
    );

    /** The collapsible header's name: its counts are bare numbers beside icons, which say nothing read aloud. */
    readonly summaryLabel = computed(() => {
        if (this._loadFailed()) return 'Отзывы. Не удалось загрузить';
        const comments = this.commentItems().length;
        return [
            'Отзывы',
            ...(comments > 0 ? [`Комментариев: ${comments}`] : []),
            ...this.tally().map(item => `${item.label}: ${item.voters.length}`),
        ].join('. ');
    });

    /** Form-state tick: recompute save/clear enablement on any form event. */
    private readonly formEvents = toSignal(this.form.events);

    /** Currently picked status (drives pill icon colouring). */
    private readonly selectedStatus = computed(() => {
        this.formEvents();
        return this.form.controls.status.value;
    });

    /** Saved vote to diff against: my current review, or the empty default. */
    private readonly baseline = computed(() => {
        const mine = this.myReview();
        return {
            status: mine?.status ?? ReviewStatus.Undecided,
            comment: (mine?.comment ?? '').trim(),
        };
    });

    /**
     * Whether the form differs from the saved vote by value (not Angular's
     * `dirty` flag, which latches on any edit and never clears when the user
     * returns to the original status/comment — legacy parity).
     */
    private readonly isChanged = computed(() => {
        this.formEvents();
        const base = this.baseline();
        const { status, comment } = this.form.getRawValue();
        return status !== base.status || comment.trim() !== base.comment;
    });

    readonly canSave = computed(() => {
        this.formEvents();
        return this.isChanged() && this.form.valid;
    });
    readonly canClear = computed(() => {
        this.formEvents();
        return this.form.controls.comment.value.trim().length > 0;
    });

    constructor() {
        // Load votes on every version change; the toast is suppressed at the HTTP
        // layer via SKIP_ERROR_NOTIFICATION, so a failure is answered here.
        toObservable(this.versionId)
            .pipe(
                // Discard any unsaved draft when switching versions so it cannot
                // leak into the next version (the component is reused, not
                // recreated, across version param changes), and collapse the
                // comment field back to its hidden default.
                tap(() => {
                    this.form.markAsPristine();
                    this._commentExpanded.set(false);
                }),
                switchMap(versionId =>
                    this.reviewService.getReviews(this.type(), versionId).pipe(
                        tap(() => this._loadFailed.set(false)),
                        catchError((error: unknown) => {
                            this.recordLoadFailure(versionId, error);
                            return of<readonly Review[]>([]);
                        }),
                    ),
                ),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(reviews => this._reviews.set(reviews));

        // The one place a saved or deleted vote reaches the list, this block's own included: the same version
        // can be open in the moderation sheet and on the page under it, and the filter keeps out an answer
        // that arrives after the block has moved on to another version.
        this.reviewService.reviewsChanged$
            .pipe(
                filter(change => change.type === this.type() && change.versionId === this.versionId()),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe(change => {
                this._loadFailed.set(false);
                this._reviews.set(change.reviews);
            });

        // Keep the form in sync with the saved vote when reviews (re)load, but
        // never clobber unsaved edits in progress.
        effect(() => {
            const mine = this.myReview();
            if (this.form.pristine) {
                this.form.setValue({
                    status: mine?.status ?? ReviewStatus.Undecided,
                    comment: mine?.comment ?? '',
                });
            }
        });
    }

    /** The feature being off is the backend's normal answer: an empty list with nothing to report. */
    private recordLoadFailure(versionId: number, error: unknown): void {
        const failed = !isFeatureDisabled(error);
        this._loadFailed.set(failed);
        if (failed) {
            this.logger.error(`Failed to load the reviews of version ${versionId}`, error);
        }
    }

    toggle(): void {
        this._opened.update(opened => !opened);
        this.logger.info('Reviews toggled', { versionId: this.versionId(), opened: this._opened() });
    }

    /**
     * Status pill clicked. Selecting a (different) status reveals the comment
     * field; re-clicking the active status collapses it again, but only while
     * the form still matches the saved vote. A changed-but-unsaved status (e.g.
     * Suggest awaiting its required comment) stays open — matching legacy.
     */
    onStatusClick({ changed }: ButtonToggleClick): void {
        if (!changed && this._commentExpanded() && !this.isChanged()) {
            this._commentExpanded.set(false);
            return;
        }
        this._commentExpanded.set(true);
    }

    canDelete(review: Review): boolean {
        return this.isModerator() || (review.reviewer === this.userName() && this.versionPending());
    }

    private pillTone(option: StatusOption, selected: ReviewStatus): IconTone {
        if (option.status !== selected) {
            return 'neutral';
        }
        return option.status === ReviewStatus.Undecided ? 'accent' : option.cssClass;
    }

    submit(): void {
        if (!this.canSave()) {
            return;
        }
        const { status, comment } = this.form.getRawValue();
        const versionId = this.versionId();
        this.reviewService
            .setReview({ type: this.type(), versionId, status, comment: comment.trim() })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: () => {
                    this.form.markAsPristine();
                    // Fold the comment field back to its hidden default after a
                    // successful save, mirroring the fresh-open state.
                    this._commentExpanded.set(false);
                    this.logger.info('Review submitted', { versionId, status });
                },
                error: (error: unknown) => this.logger.error('Failed to submit review', error),
            });
    }

    clearComment(): void {
        this.form.controls.comment.setValue('');
        this.form.controls.comment.markAsDirty();
    }

    deleteReview(review: Review): void {
        const versionId = this.versionId();
        this.confirmation
            .open({
                title: 'Удаление отзыва',
                message: `Удалить отзыв пользователя ${review.reviewer}?`,
                buttons: [
                    { key: 'cancel', label: 'Отмена', variant: 'text' },
                    { key: 'confirm', label: 'Удалить', accent: 'danger' },
                ],
            })
            .pipe(
                filter(result => result === 'confirm'),
                switchMap(() =>
                    this.reviewService.deleteReview({ type: this.type(), versionId, reviewer: review.reviewer }),
                ),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: () => this.logger.info('Review deleted', { versionId, reviewer: review.reviewer }),
                error: (error: unknown) => this.logger.error('Failed to delete review', error),
            });
    }
}
