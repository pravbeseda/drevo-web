import { AuthService } from '../../../../services/auth/auth.service';
import { ClipboardService } from '../../../../services/clipboard/clipboard.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { PictureService } from '../../../../services/pictures/picture.service';
import { ErrorComponent } from '../../../../shared/components/error/error.component';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PendingBannerComponent } from '../../components/pending-banner/pending-banner.component';
import { PictureDeleteDialogData } from '../../components/picture-delete-dialog/picture-delete-dialog.component';
import { PictureEditDialogData } from '../../components/picture-edit-dialog/picture-edit-dialog.component';
import { pictureFileError } from '../../helpers/picture-file';
import { requestedPicture } from '../../helpers/requested-picture';
import { PendingAction } from '../../models/pending.model';
import { PictureResolveResult } from '../../resolvers/picture.resolver';
import { isPlatformBrowser } from '@angular/common';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    ElementRef,
    inject,
    linkedSignal,
    PLATFORM_ID,
    signal,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LoggerService, NotificationService, SKIP_ERROR_NOTIFICATION, WINDOW } from '@drevo-web/core';
import {
    Picture,
    PictureChangeErrors,
    PictureDecisionOutcome,
    PictureDeletionOutcome,
    PictureDescription,
    PictureEdit,
    PictureEditOutcome,
    PicturePending,
    PictureUsage,
} from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { FormatDatePipe } from '@drevo-web/ui/format-date';
import { ModalService } from '@drevo-web/ui/modal';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { EMPTY, endWith, merge, Observable, of, startWith, Subject, switchAll, switchMap } from 'rxjs';
import { catchError, filter, finalize, map } from 'rxjs/operators';

const NO_ERRORS: PictureChangeErrors = { title: undefined, source: undefined, reason: undefined, other: undefined };
const DELETION_FAILED_MESSAGE = 'Не удалось удалить иллюстрацию';
const ONLY_BY_MODERATOR_REASON = 'теперь это можно сделать только через модератора';
const ONLY_BY_MODERATOR_MESSAGE =
    'Теперь изменить иллюстрацию можно только через модератора. Сохраните ещё раз, чтобы отправить изменение на модерацию.';

interface EditAction extends Pick<PictureEditDialogData, 'heading' | 'confirmLabel' | 'previewUrl' | 'asksReason'> {
    readonly send: (edit: PictureEdit) => Observable<PictureEditOutcome>;
    readonly successMessage: string;
    readonly errorMessage: string;
}

function hasStatus(error: unknown, ...statuses: readonly number[]): boolean {
    return error instanceof HttpErrorResponse && statuses.includes(error.status);
}

function isNotFound(error: unknown): boolean {
    return hasStatus(error, 404);
}

function firstOf({ title, source, reason, other }: PictureChangeErrors): string | undefined {
    return title ?? source ?? reason ?? other;
}

/** Another try is no use: the picture is gone, or the reader is signed out and on the way to the login form. */
function isFinal(error: unknown): boolean {
    return hasStatus(error, 404, 401);
}

/**
 * What the reader has confirmed is seen through even after they leave, and a toast tells how it ended.
 * So no write here is tied to the life of the page, nor is a dialog: `ModalService` closes those when the
 * reader navigates (all but one opened while another page is loading, #689).
 */
@Component({
    selector: 'app-picture-detail',
    imports: [
        ErrorComponent,
        SidebarActionComponent,
        PendingBannerComponent,
        FormatDatePipe,
        RouterLink,
        SpinnerComponent,
        UserLinkComponent,
    ],
    templateUrl: './picture-detail.component.html',
    styleUrl: './picture-detail.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureDetailComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly authService = inject(AuthService);
    private readonly lightboxService = inject(PictureLightboxService);
    private readonly pictureService = inject(PictureService);
    private readonly notificationService = inject(NotificationService);
    private readonly modalService = inject(ModalService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly router = inject(Router);
    private readonly logger = inject(LoggerService).withContext('PictureDetail');
    private readonly clipboard = inject(ClipboardService);
    private readonly platformId = inject(PLATFORM_ID);
    private readonly window = inject(WINDOW);
    private readonly destroyRef = inject(DestroyRef);

    private readonly fileInputRef = viewChild<ElementRef<HTMLInputElement>>('fileInput');

    private readonly resolveResult = toSignal(
        this.route.data.pipe(map(data => data['picture'] as PictureResolveResult)),
    );

    private readonly user = toSignal(this.authService.user$);

    /** A direct change replaces the resolved picture with what the API answered. */
    private readonly _picture = linkedSignal(() => {
        const result = this.resolveResult();
        return typeof result === 'object' ? result : undefined;
    });
    readonly picture = this._picture.asReadonly();

    protected readonly texts = computed(() => {
        const { title, source } = this.picture() ?? {};
        return [
            {
                label: 'Описание',
                text: title,
                testId: 'detail-title',
                editLabel: 'Редактировать описание',
                isVerbatim: false,
            },
            {
                label: 'Источник',
                text: source,
                testId: 'detail-source',
                editLabel: 'Редактировать источник',
                isVerbatim: true,
            },
        ].filter(({ text }) => text !== undefined);
    });

    readonly isLoadError = computed(() => this.resolveResult() === 'load-error');

    readonly canEdit = computed(() => this.user()?.permissions.canEdit ?? false);
    readonly canModerate = computed(() => this.user()?.permissions.canModerate ?? false);
    readonly currentUserId = computed(() => this.user()?.id);

    private readonly pictureId = computed(() => this.picture()?.id);
    /** Also when it was sent from an earlier visit: it would overwrite a change made now. */
    protected readonly isSubmitting = computed(() => {
        const id = this.pictureId();
        return id !== undefined && this.pictureService.sendingPictures().has(id);
    });
    private readonly _refreshPendingSubject = new Subject<void>();
    private readonly _usageFromRefusalSubject = new Subject<PictureUsage>();
    private readonly _pendingActionInProgress = signal<number | undefined>(undefined);
    readonly pendingActionInProgress = this._pendingActionInProgress.asReadonly();

    private readonly loadedPendingChanges = toSignal(
        toObservable(this.pictureId).pipe(
            switchMap(id =>
                id
                    ? this._refreshPendingSubject.pipe(
                          map(() => this.reloadPending(id)),
                          startWith(this.loadPending(id)),
                          switchAll(),
                      )
                    : of([]),
            ),
        ),
        { initialValue: [] as readonly PicturePending[] },
    );
    /** A request that is settled leaves it at once, ahead of the list loaded anew. */
    private readonly _pendingChanges = linkedSignal(() => this.loadedPendingChanges());
    readonly pendingChanges = this._pendingChanges.asReadonly();

    /** Absent when it could not be loaded. A refused deletion names the pages anew, and drops a load still on its way. */
    private readonly usageResult = toSignal(
        merge(toObservable(this.pictureId), this._usageFromRefusalSubject).pipe(
            switchMap(source => {
                if (typeof source === 'object') return of(source);
                return source ? this.loadUsage(source) : of(undefined);
            }),
        ),
        { initialValue: 'loading' as const },
    );

    private readonly usage = computed(() => {
        const result = this.usageResult();
        return typeof result === 'object' ? result : undefined;
    });
    protected readonly isUsageLoading = computed(() => this.usageResult() === 'loading');

    protected readonly usageSections = computed(() => {
        const { articles, news } = this.usage() ?? {};
        return [
            {
                label: 'Используется в статьях',
                pages: articles,
                path: '/articles',
                testId: 'detail-articles',
                linkTestId: 'detail-article-link',
                isOptional: false,
            },
            {
                label: 'Используется в новостях',
                pages: news,
                path: '/news',
                testId: 'detail-news',
                linkTestId: 'detail-news-link',
                isOptional: true,
            },
        ].filter(({ pages, isOptional }) => !isOptional || (pages && pages.length > 0));
    });

    readonly canDelete = computed(() => {
        const usage = this.usage();
        return !this.isSubmitting() && usage?.articles.length === 0 && usage.news.length === 0;
    });

    constructor() {
        this.pictureService.changed$.pipe(takeUntilDestroyed()).subscribe(picture => {
            this.updateShown(picture.id, () => picture);
            // What the waiting requests would change is told by comparing them with the picture.
            this.refreshPending(picture.id);
        });
        this.pictureService.requested$.pipe(takeUntilDestroyed()).subscribe(id => this.refreshPending(id));
    }

    private loadPending(id: number): Observable<readonly PicturePending[]> {
        return this.pictureService.getPicturePending(id).pipe(
            // The requests on the page until now are another picture's, and their buttons work.
            startWith([]),
            catchError((error: unknown) => {
                this.logger.error('Failed to load picture pending changes', error);
                return EMPTY;
            }),
        );
    }

    /** After a change that was made: a failure leaves the list as it is and does not cover the change's own toast. */
    private reloadPending(id: number): Observable<readonly PicturePending[]> {
        return this.pictureService.getPicturePending(id, new HttpContext().set(SKIP_ERROR_NOTIFICATION, true)).pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to reload picture pending changes', error);
                return EMPTY;
            }),
        );
    }

    private loadUsage(id: number): Observable<PictureUsage | 'loading' | undefined> {
        return this.pictureService.getPictureUsage(id).pipe(
            startWith('loading' as const),
            catchError((error: unknown) => {
                this.logger.error('Failed to load picture usage', error);
                return of(undefined);
            }),
        );
    }

    /** A drag that selects a text to copy ends in a click too. */
    onTextClick(): void {
        const selection = this.window?.getSelection();
        if (selection && !selection.isCollapsed) return;
        this.editTexts();
    }

    editTexts(): void {
        const pic = this.picture();
        if (!pic || !this.canEdit() || this.isSubmitting()) return;

        // The rank as well: a server that could not check who is reading answers as to a guest, with `canEdit: false`.
        this.runEdit(pic, this.textEdit(pic, this.canModerate() || pic.canEdit)).subscribe();
    }

    private textEdit(pic: Picture, isDirect: boolean): EditAction {
        return {
            heading: 'Изменение описания',
            confirmLabel: 'Сохранить',
            previewUrl: pic.imageUrl,
            asksReason: !isDirect,
            send: edit => {
                if (edit.title === pic.title && edit.source === pic.source) return EMPTY;
                return isDirect
                    ? this.pictureService.updatePicture(pic.id, edit)
                    : this.pictureService.requestEdit(pic.id, edit);
            },
            successMessage: 'Иллюстрация изменена',
            errorMessage: 'Не удалось изменить иллюстрацию',
        };
    }

    onImageClick(): void {
        const pic = this.picture();
        if (!pic) return;

        this.logger.info('Opening lightbox from detail', { id: pic.id });

        this.lightboxService.openWithPicture(pic);
    }

    selectFile(): void {
        if (this.isSubmitting()) return;
        this.fileInputRef()?.nativeElement.click();
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        // Reset input so the same file can be re-selected
        input.value = '';

        if (!file) return;

        const error = pictureFileError(file);
        if (error) {
            this.notificationService.error(error);
            return;
        }

        this.replaceFile(file);
    }

    private replaceFile(file: File): void {
        const pic = this.picture();
        if (!pic) return;

        const previewUrl = URL.createObjectURL(file);
        const isDirect = this.canModerate();

        this.runEdit(pic, {
            heading: 'Замена файла',
            confirmLabel: 'Заменить',
            previewUrl,
            asksReason: !isDirect,
            send: edit =>
                isDirect
                    ? this.pictureService.replaceFile(pic.id, file, edit)
                    : this.pictureService.requestEdit(pic.id, edit, file),
            successMessage: 'Файл иллюстрации заменён',
            errorMessage: 'Не удалось заменить файл иллюстрации',
        })
            .pipe(finalize(() => URL.revokeObjectURL(previewUrl)))
            .subscribe();
    }

    /** Asks for the texts and sends them; a refusal or a failure gives them back in the same dialog. */
    private runEdit(
        pic: Picture,
        action: EditAction,
        draft: Pick<Picture, 'title' | 'source'> & Partial<PictureEdit> = pic,
        errors = NO_ERRORS,
    ): Observable<never> {
        const { heading, confirmLabel, previewUrl, asksReason } = action;
        const { title, source, reason } = draft;

        return this.modalService
            .open<PictureEditDialogData, PictureEdit>(
                () =>
                    import('../../components/picture-edit-dialog/picture-edit-dialog.component').then(
                        m => m.PictureEditDialogComponent,
                    ),
                {
                    data: { heading, confirmLabel, previewUrl, title, source, reason, asksReason, errors },
                    disableClose: true,
                },
            )
            .pipe(
                filter(edit => edit !== undefined),
                switchMap(edit => this.sendEdit(pic, action, edit)),
            );
    }

    private sendEdit(pic: Picture, action: EditAction, edit: PictureEdit): Observable<never> {
        return action.send(edit).pipe(
            switchMap(outcome => this.applyEdit(outcome, pic, action, edit)),
            catchError((error: unknown) => {
                this.logger.error('Failed to edit picture', error);
                this.notificationService.error(action.errorMessage);
                return isFinal(error) || !this.isReaderAt(pic.id) ? EMPTY : this.runEdit(pic, action, edit);
            }),
        );
    }

    private applyEdit(
        outcome: PictureEditOutcome,
        pic: Picture,
        action: EditAction,
        edit: PictureEdit,
    ): Observable<never> {
        const details = { id: pic.id, action: action.heading };

        switch (outcome.status) {
            case 'changed':
                this.logger.info('Picture changed', details);
                this.notificationService.success(action.successMessage);
                return EMPTY;
            case 'requested':
                this.logger.info('Picture change requested', details);
                this.notificationService.info('Изменение иллюстрации отправлено на модерацию');
                return EMPTY;
            case 'not-editable':
                this.logger.info('Picture is no longer editable', details);
                this.updateShown(pic.id, shown => ({ ...shown, canEdit: false }));
                return this.askAgain(pic.id, action.errorMessage, ONLY_BY_MODERATOR_REASON, () =>
                    this.runEdit(pic, this.textEdit(pic, false), edit, {
                        ...NO_ERRORS,
                        other: ONLY_BY_MODERATOR_MESSAGE,
                    }),
                );
            case 'refused':
                this.logger.warn('Picture change refused', { ...details, errors: outcome.errors });
                return this.askAgain(pic.id, action.errorMessage, firstOf(outcome.errors), () =>
                    this.runEdit(pic, action, edit, outcome.errors),
                );
        }
    }

    /** No dialog opens over another page or picture; there a toast tells of the refusal. */
    private askAgain(
        id: number,
        failureMessage: string,
        reason: string | undefined,
        ask: () => Observable<never>,
    ): Observable<never> {
        if (this.isReaderAt(id)) return ask();
        this.notificationService.error(reason ? `${failureMessage}: ${reason}` : failureMessage);
        return EMPTY;
    }

    /** The page may show another picture by the time an answer comes. */
    private isShown(id: number): boolean {
        return this.pictureId() === id;
    }

    /** Whether to ask or lead the reader on; the page is still there while the one they go to is loading. */
    private isReaderAt(id: number): boolean {
        return this.isShown(id) && !this.destroyRef.destroyed && !this.router.currentNavigation();
    }

    private updateShown(id: number, change: (shown: Picture) => Picture): void {
        this._picture.update(shown => (shown?.id === id ? change(shown) : shown));
    }

    deletePicture(): void {
        const pic = this.picture();
        if (!pic || !this.canDelete()) return;

        this.runDeletion(pic).subscribe();
    }

    /** A refusal or a failure gives a typed reason back in the same dialog, unless the picture cannot be deleted at all. */
    private runDeletion(pic: Picture, draft?: string, errors = NO_ERRORS): Observable<never> {
        const reason$: Observable<string | undefined> = this.canModerate()
            ? this.confirmDeletion()
            : this.askDeletionReason(draft, errors);

        return reason$.pipe(
            switchMap(reason =>
                (reason === undefined
                    ? this.pictureService.deletePicture(pic.id)
                    : this.pictureService.requestDeletion(pic.id, reason)
                ).pipe(
                    switchMap(outcome => this.applyDeletion(outcome, pic, reason)),
                    catchError((error: unknown) => {
                        this.logger.error('Failed to delete picture', error);
                        this.notificationService.error(DELETION_FAILED_MESSAGE);
                        return isFinal(error) || reason === undefined || !this.isReaderAt(pic.id)
                            ? EMPTY
                            : this.runDeletion(pic, reason);
                    }),
                ),
            ),
        );
    }

    private applyDeletion(
        outcome: PictureDeletionOutcome,
        pic: Picture,
        reason: string | undefined,
    ): Observable<never> {
        switch (outcome.status) {
            case 'deleted':
                this.logger.info('Picture deleted', { id: pic.id });
                this.notificationService.success('Иллюстрация удалена');
                if (this.isReaderAt(pic.id)) void this.router.navigate(['/pictures']);
                return EMPTY;
            case 'requested':
                this.logger.info('Picture deletion requested', { id: pic.id });
                this.notificationService.info('Запрос на удаление иллюстрации отправлен на модерацию');
                return EMPTY;
            case 'in-use':
                this.explainInUse(pic.id, outcome.usage);
                return EMPTY;
            case 'refused':
                this.logger.warn('Picture deletion refused', { id: pic.id, errors: outcome.errors });
                if (reason !== undefined) {
                    return this.askAgain(pic.id, DELETION_FAILED_MESSAGE, firstOf(outcome.errors), () =>
                        this.runDeletion(pic, reason, outcome.errors),
                    );
                }
                // The confirmation of a moderator has no place for the refusal.
                this.notificationService.error(outcome.errors.other ?? DELETION_FAILED_MESSAGE);
                return EMPTY;
        }
    }

    /** The page that came to show the picture is not among the ones loaded; the refusal names it. */
    private explainInUse(id: number, usage: PictureUsage): void {
        this.logger.info('Picture is in use, not deleted', { id });
        this.notificationService.error('Иллюстрация используется в статьях или новостях и не может быть удалена');
        if (this.isShown(id)) this._usageFromRefusalSubject.next(usage);
    }

    /** A moderator deletes directly, so there is no reason to pass on. */
    private confirmDeletion(): Observable<undefined> {
        return this.confirmationService
            .open({
                title: 'Удаление иллюстрации',
                message: 'Вы уверены, что хотите удалить эту иллюстрацию?',
                buttons: [
                    { key: 'cancel', label: 'Отмена' },
                    { key: 'confirm', label: 'Удалить', accent: 'danger' },
                ],
                disableClose: true,
            })
            .pipe(
                filter(result => result === 'confirm'),
                map(() => undefined),
            );
    }

    private askDeletionReason(reason: string | undefined, errors: PictureChangeErrors): Observable<string> {
        return this.modalService
            .open<PictureDeleteDialogData, string>(
                () =>
                    import('../../components/picture-delete-dialog/picture-delete-dialog.component').then(
                        m => m.PictureDeleteDialogComponent,
                    ),
                { data: { reason, errors }, disableClose: true },
            )
            .pipe(filter(typed => typed !== undefined));
    }

    openPendingImage(pending: PicturePending): void {
        const { imageUrl } = pending;
        if (!imageUrl) return;

        this.lightboxService.openWithPicture({
            ...requestedPicture(pending),
            user: pending.requester.name,
            date: pending.date,
            thumbnailUrl: imageUrl,
        });
    }

    copyInsertCode(): void {
        const pic = this.picture();
        if (!pic || !isPlatformBrowser(this.platformId)) {
            return;
        }

        const code = `@${pic.id}@`;
        this.clipboard.copy(code, { success: 'Код скопирован', failure: `Не удалось скопировать код ${code}` });
    }

    private refreshPending(id: number): void {
        if (this.isShown(id)) this._refreshPendingSubject.next();
    }

    private afterPendingResolved(resolved: PicturePending, pendingAction: PendingAction): void {
        // The backend's approval deletes every pending of the picture, so only a rejection can leave work here.
        // shortcut: the list may be stale under concurrent moderation; refetch it if that becomes common
        const hasMoreToModerate =
            pendingAction === 'reject' &&
            this.pendingChanges().some(
                pending => pending.id !== resolved.id && pending.requester.id !== this.currentUserId(),
            );
        if (pendingAction === 'cancel' || hasMoreToModerate) {
            // In place: another request may hold texts the moderator has been correcting.
            this._pendingChanges.update(changes => changes.filter(({ id }) => id !== resolved.id));
            this.refreshPending(resolved.picture.id);
            return;
        }
        this.openPicturesHistory();
    }

    private openPicturesHistory(): void {
        void this.router.navigate(['/history/pictures']);
    }

    private reloadCurrentPage(): void {
        const currentUrl = this.router.url;
        this.router
            .navigateByUrl('/', { skipLocationChange: true })
            .then(success => {
                if (success) {
                    return this.router.navigateByUrl(currentUrl);
                }
                this.logger.error('Page reload: intermediate navigation was cancelled');
                return false;
            })
            .catch((error: unknown) => {
                this.logger.error('Page reload failed', error);
            });
    }

    private approve(pending: PicturePending, correction?: PictureDescription): Observable<PictureDecisionOutcome> {
        const decision$ = this.pictureService.approvePending(pending.id);
        if (!correction) return decision$;

        return decision$.pipe(
            switchMap(outcome =>
                outcome.status === 'done'
                    ? this.saveCorrection(pending, correction).pipe(endWith(outcome))
                    : of(outcome),
            ),
        );
    }

    /** After the approval, which takes no texts and writes the ones asked for. */
    private saveCorrection(pending: PicturePending, correction: PictureDescription): Observable<never> {
        const approved = requestedPicture(pending);
        return this.sendEdit(
            approved,
            {
                ...this.textEdit(approved, true),
                heading: 'Правки к одобренному изменению',
                successMessage: 'Изменение иллюстрации одобрено с вашими правками',
                errorMessage: 'Изменение иллюстрации одобрено, но ваши правки не сохранены',
            },
            { ...correction, reason: undefined },
        );
    }

    runPendingAction(pending: PicturePending, pendingAction: PendingAction, correction?: PictureDescription): void {
        if (this._pendingActionInProgress() !== undefined) return;

        let request$: Observable<PictureDecisionOutcome>;
        let successMessage: string;
        let errorMessage: string;
        let logMessage: string;

        switch (pendingAction) {
            case 'cancel':
                request$ = this.pictureService.withdrawPending(pending.id);
                successMessage = 'Изменение иллюстрации отменено';
                errorMessage = 'Не удалось отменить изменение иллюстрации';
                logMessage = 'Pending cancellation submitted';
                break;
            case 'approve':
                request$ = this.approve(pending, correction);
                successMessage = 'Изменение иллюстрации одобрено';
                errorMessage = 'Не удалось одобрить изменение иллюстрации';
                logMessage = 'Pending approval submitted';
                break;
            case 'reject':
                request$ = this.pictureService.withdrawPending(pending.id);
                successMessage = 'Изменение иллюстрации отклонено';
                errorMessage = 'Не удалось отклонить изменение иллюстрации';
                logMessage = 'Pending rejection submitted';
                break;
        }

        this._pendingActionInProgress.set(pending.id);
        request$.pipe(finalize(() => this._pendingActionInProgress.set(undefined))).subscribe({
            next: outcome => {
                if (outcome.status === 'in-use') {
                    this.explainInUse(pending.picture.id, outcome.usage);
                    return;
                }
                // What became of a correction has been told already.
                if (!correction) this.notificationService.success(successMessage);
                this.logger.info(logMessage, { pendingId: pending.id, pictureId: pending.picture.id });
                if (this.isReaderAt(pending.picture.id)) this.afterPendingResolved(pending, pendingAction);
            },
            error: (error: unknown) => {
                if (isNotFound(error)) {
                    const notFoundMessage =
                        pendingAction === 'cancel'
                            ? 'Решение по этому изменению иллюстрации уже принято'
                            : 'Решение по этому изменению иллюстрации уже принято, либо пользователь его отменил';
                    this.notificationService.info(notFoundMessage);
                    this.logger.info('Pending action returned 404', {
                        pendingId: pending.id,
                        action: pendingAction,
                    });
                    if (!this.isReaderAt(pending.picture.id)) return;
                    // After a 404 the loaded list is stale, so the fresh queue shows what is left.
                    if (pendingAction === 'cancel') {
                        this.reloadCurrentPage();
                    } else {
                        this.openPicturesHistory();
                    }
                    return;
                }
                this.logger.error(logMessage, error);
                this.notificationService.error(errorMessage);
            },
        });
    }
}
