import { AuthService } from '../../../../services/auth/auth.service';
import { ClipboardService } from '../../../../services/clipboard/clipboard.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { PictureEditResult, PictureService } from '../../../../services/pictures/picture.service';
import { ErrorComponent } from '../../../../shared/components/error/error.component';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PendingBannerComponent } from '../../components/pending-banner/pending-banner.component';
import { PictureDeleteDialogData } from '../../components/picture-delete-dialog/picture-delete-dialog.component';
import { PictureEditDialogData } from '../../components/picture-edit-dialog/picture-edit-dialog.component';
import { PendingAction } from '../../models/pending.model';
import { PictureResolveResult } from '../../resolvers/picture.resolver';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
import { LoggerService, NotificationService, WINDOW } from '@drevo-web/core';
import { Picture, PictureArticle, PictureEdit, PicturePending } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { FormatDatePipe } from '@drevo-web/ui/format-date';
import { ModalService } from '@drevo-web/ui/modal';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { defer, EMPTY, merge, Observable, of, startWith, Subject, switchMap } from 'rxjs';
import { catchError, filter, finalize, map, tap } from 'rxjs/operators';

const MAX_FILE_SIZE_BYTES = 500 * 1024;
const ALLOWED_FILE_TYPE = 'image/jpeg';

interface EditAction extends Pick<PictureEditDialogData, 'heading' | 'confirmLabel' | 'previewUrl'> {
    readonly send: (edit: PictureEdit) => Observable<PictureEditResult>;
    readonly successMessage: string;
    readonly errorMessage: string;
}

function isNotFound(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 404;
}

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

    /** A direct edit replaces the resolved picture with what the API answered. */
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
    readonly currentUserName = computed(() => this.user()?.name ?? '');

    private readonly _isSubmitting = signal(false);
    readonly isSubmitting = this._isSubmitting.asReadonly();

    // Articles
    private readonly pictureId = computed(() => this.picture()?.id);
    private readonly _refreshPendingSubject = new Subject<void>();
    private readonly _pendingActionInProgress = signal<number | undefined>(undefined);
    readonly pendingActionInProgress = this._pendingActionInProgress.asReadonly();

    readonly pendingChanges = toSignal(
        merge(toObservable(this.pictureId), this._refreshPendingSubject.pipe(map(() => this.pictureId()))).pipe(
            switchMap(id =>
                id
                    ? this.pictureService.getPicturePending(id).pipe(
                          catchError((error: unknown) => {
                              this.logger.error('Failed to load picture pending changes', error);
                              return of([] as readonly PicturePending[]);
                          }),
                      )
                    : of([] as readonly PicturePending[]),
            ),
        ),
        { initialValue: [] as readonly PicturePending[] },
    );

    private readonly articlesResult = toSignal(
        toObservable(this.pictureId).pipe(
            switchMap(id =>
                id
                    ? this.pictureService.getPictureArticles(id).pipe(
                          map(articles => ({ articles, loading: false as const })),
                          startWith({
                              articles: undefined as readonly PictureArticle[] | undefined,
                              loading: true as const,
                          }),
                          catchError((error: unknown) => {
                              this.logger.error('Failed to load articles', error);
                              return of({
                                  articles: undefined as readonly PictureArticle[] | undefined,
                                  loading: false as const,
                              });
                          }),
                      )
                    : of({ articles: undefined as readonly PictureArticle[] | undefined, loading: false as const }),
            ),
        ),
    );

    readonly articles = computed(() => this.articlesResult()?.articles);
    readonly articlesLoading = computed(() => this.articlesResult()?.loading ?? false);
    readonly canDelete = computed(() => {
        if (this._isSubmitting() || this.articlesLoading()) return false;
        const articleList = this.articles();
        return articleList?.length === 0;
    });

    /** A drag that selects a text to copy ends in a click too. */
    onTextClick(): void {
        const selection = this.window?.getSelection();
        if (selection && !selection.isCollapsed) return;
        this.editTexts();
    }

    editTexts(): void {
        const pic = this.picture();
        if (!pic || !this.canEdit() || this._isSubmitting()) return;

        this.requestEdit(pic, {
            heading: 'Изменение описания',
            confirmLabel: 'Сохранить',
            previewUrl: pic.imageUrl,
            send: edit =>
                edit.title === pic.title && edit.source === pic.source
                    ? EMPTY
                    : this.pictureService.updatePicture(pic.id, edit),
            successMessage: 'Изменения сохранены',
            errorMessage: 'Не удалось сохранить изменения',
        })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe();
    }

    onImageClick(): void {
        const pic = this.picture();
        if (!pic) return;

        this.logger.info('Opening lightbox from detail', { id: pic.id });

        this.lightboxService.openWithPicture(pic);
    }

    selectFile(): void {
        if (this._isSubmitting()) return;
        this.fileInputRef()?.nativeElement.click();
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        // Reset input so the same file can be re-selected
        input.value = '';

        if (!file) return;

        if (file.type !== ALLOWED_FILE_TYPE) {
            this.notificationService.error('Допустимый формат — только JPEG');
            return;
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
            this.notificationService.error('Максимальный размер файла — 500 КБ');
            return;
        }

        this.replaceFile(file);
    }

    private replaceFile(file: File): void {
        const pic = this.picture();
        if (!pic) return;

        const previewUrl = URL.createObjectURL(file);

        this.requestEdit(pic, {
            heading: 'Замена файла',
            confirmLabel: 'Заменить',
            previewUrl,
            send: edit => this.pictureService.replaceFile(pic.id, file, edit),
            successMessage: 'Файл заменён',
            errorMessage: 'Не удалось заменить файл',
        })
            .pipe(
                finalize(() => URL.revokeObjectURL(previewUrl)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe();
    }

    /** Asks for the texts and sends them; a failure gives them back in the same dialog, unless the picture is gone. */
    private requestEdit(
        pic: Picture,
        action: EditAction,
        draft: Pick<Picture, 'title' | 'source'> & Partial<PictureEdit> = pic,
    ): Observable<PictureEditResult> {
        const { heading, confirmLabel, previewUrl } = action;
        const { title, source, reason } = draft;

        return this.modalService
            .open<PictureEditDialogData, PictureEdit>(
                () =>
                    import('../../components/picture-edit-dialog/picture-edit-dialog.component').then(
                        m => m.PictureEditDialogComponent,
                    ),
                {
                    data: {
                        heading,
                        confirmLabel,
                        previewUrl,
                        title,
                        source,
                        reason,
                        asksReason: !this.canModerate(),
                    },
                    disableClose: true,
                },
            )
            .pipe(
                filter(edit => edit !== undefined),
                switchMap(edit =>
                    this.submitting(action.send(edit)).pipe(
                        tap(result => {
                            this.applyEdit(result, action.successMessage);
                            this.logger.info('Picture edit submitted', { id: pic.id, action: heading });
                        }),
                        catchError((error: unknown) => {
                            this.logger.error('Failed to edit picture', error);
                            this.notificationService.error(action.errorMessage);
                            return isNotFound(error) ? EMPTY : this.requestEdit(pic, action, edit);
                        }),
                    ),
                ),
            );
    }

    private applyEdit({ picture }: PictureEditResult, successMessage: string): void {
        if (picture) {
            this._picture.update(current => (current?.id === picture.id ? picture : current));
            this.notificationService.success(successMessage);
        } else {
            this.refreshPending();
            this.notificationService.info('Изменение отправлено на модерацию');
        }
    }

    private submitting<T>(request$: Observable<T>): Observable<T> {
        return defer(() => {
            this._isSubmitting.set(true);
            return request$.pipe(finalize(() => this._isSubmitting.set(false)));
        });
    }

    deletePicture(): void {
        const pic = this.picture();
        if (!pic || !this.canDelete()) return;

        this.requestDeletion(pic).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    }

    /** A failure gives a typed reason back in the same dialog, unless the picture cannot be deleted at all. */
    private requestDeletion(pic: Picture, draft?: string): Observable<PictureEditResult> {
        const reason$: Observable<string | undefined> = this.canModerate()
            ? this.confirmDeletion()
            : this.askDeletionReason(draft);

        return reason$.pipe(
            switchMap(reason =>
                this.submitting(this.pictureService.deletePicture(pic.id, reason)).pipe(
                    tap(result => {
                        this.applyDeletion(result);
                        this.logger.info('Delete submitted', { id: pic.id });
                    }),
                    catchError((error: unknown) => {
                        const isUsed = error instanceof HttpErrorResponse && error.status === 409;
                        this.logger.error('Failed to delete picture', error);
                        this.notificationService.error(
                            isUsed
                                ? 'Иллюстрация используется в статьях и не может быть удалена'
                                : 'Не удалось удалить иллюстрацию',
                        );
                        return isUsed || isNotFound(error) || reason === undefined
                            ? EMPTY
                            : this.requestDeletion(pic, reason);
                    }),
                ),
            ),
        );
    }

    private applyDeletion({ picture }: PictureEditResult): void {
        if (picture) {
            this.notificationService.success('Иллюстрация удалена');
            void this.router.navigate(['/pictures']);
        } else {
            this.refreshPending();
            this.notificationService.info('Запрос на удаление отправлен на модерацию');
        }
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

    private askDeletionReason(draft: string | undefined): Observable<string> {
        return this.modalService
            .open<PictureDeleteDialogData, string>(
                () =>
                    import('../../components/picture-delete-dialog/picture-delete-dialog.component').then(
                        m => m.PictureDeleteDialogComponent,
                    ),
                { data: { reason: draft }, disableClose: true },
            )
            .pipe(filter(reason => reason !== undefined));
    }

    openPendingImage(pending: PicturePending): void {
        const picture = this.picture();
        if (!picture || !pending.pendingImageUrl) return;

        const lightboxPicture: Picture = {
            ...picture,
            id: pending.pictureId,
            title: pending.title ?? pending.currentTitle ?? picture.title,
            user: pending.user,
            date: pending.date,
            width: pending.width ?? pending.currentWidth,
            height: pending.height ?? pending.currentHeight,
            imageUrl: pending.pendingImageUrl,
            thumbnailUrl: pending.pendingImageUrl,
        };

        this.lightboxService.openWithPicture(lightboxPicture);
    }

    copyInsertCode(): void {
        const pic = this.picture();
        if (!pic || !isPlatformBrowser(this.platformId)) {
            return;
        }

        const code = `@${pic.id}@`;
        this.clipboard.copy(code, { success: 'Код скопирован', failure: `Не удалось скопировать код ${code}` });
    }

    private refreshPending(): void {
        this._refreshPendingSubject.next();
    }

    private afterPendingResolved(resolved: PicturePending, pendingAction: PendingAction): void {
        // The backend's approval deletes every pending of the picture, so only a rejection can leave work here.
        // shortcut: the list may be stale under concurrent moderation; refetch it if that becomes common
        const hasMoreToModerate =
            pendingAction === 'reject' &&
            this.pendingChanges().some(
                pending => pending.id !== resolved.id && pending.user !== this.currentUserName(),
            );
        if (pendingAction === 'cancel' || hasMoreToModerate) {
            this.reloadCurrentPage();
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

    runPendingAction(pending: PicturePending, pendingAction: PendingAction): void {
        if (this._pendingActionInProgress() === pending.id) return;

        let request$: Observable<void>;
        let successMessage: string;
        let errorMessage: string;
        let logMessage: string;

        switch (pendingAction) {
            case 'cancel':
                request$ = this.pictureService.cancelPending(pending.id);
                successMessage = 'Изменение отменено';
                errorMessage = 'Не удалось отменить изменение';
                logMessage = 'Pending cancellation submitted';
                break;
            case 'approve':
                request$ = this.pictureService.approvePending(pending.id);
                successMessage = 'Изменение одобрено';
                errorMessage = 'Не удалось одобрить изменение';
                logMessage = 'Pending approval submitted';
                break;
            case 'reject':
                request$ = this.pictureService.rejectPending(pending.id);
                successMessage = 'Изменение отклонено';
                errorMessage = 'Не удалось отклонить изменение';
                logMessage = 'Pending rejection submitted';
                break;
        }

        this._pendingActionInProgress.set(pending.id);
        request$
            .pipe(
                takeUntilDestroyed(this.destroyRef),
                finalize(() => this._pendingActionInProgress.set(undefined)),
            )
            .subscribe({
                next: () => {
                    this.notificationService.success(successMessage);
                    this.logger.info(logMessage, { pendingId: pending.id, pictureId: pending.pictureId });
                    this.afterPendingResolved(pending, pendingAction);
                },
                error: (error: unknown) => {
                    if (isNotFound(error)) {
                        const notFoundMessage =
                            pendingAction === 'cancel'
                                ? 'Решение по этому предложению уже принято'
                                : 'Решение по этому предложению уже принято, либо пользователь отменил предложение';
                        this.notificationService.info(notFoundMessage);
                        // After a 404 the loaded list is stale, so the fresh queue shows what is left.
                        if (pendingAction === 'cancel') {
                            this.reloadCurrentPage();
                        } else {
                            this.openPicturesHistory();
                        }
                        this.logger.info('Pending action returned 404', {
                            pendingId: pending.id,
                            action: pendingAction,
                        });
                        return;
                    }
                    this.notificationService.error(errorMessage);
                    this.logger.error(logMessage, error);
                },
            });
    }
}
