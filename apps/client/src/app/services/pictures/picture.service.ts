import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { PictureApiService } from './picture-api.service';
import { DEFAULT_PICTURES_PAGE_SIZE, MAX_PICTURE_ID } from './picture.constants';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, Signal, signal } from '@angular/core';
import { ACCOUNT_RESTRICTED_PROBLEM, readApiErrorBody, readApiRefusal } from '@drevo-web/core';
import {
    Picture,
    PictureBatchResponse,
    PictureChangeRequestDto,
    PictureDecisionOutcome,
    PictureDeletionOutcome,
    PictureDescription,
    PictureDto,
    PictureEdit,
    PictureEditOutcome,
    PictureInUse,
    PictureListParams,
    PictureListResponse,
    PicturePending,
    PicturePendingListResponse,
    PictureRefused,
    PictureRequestDto,
    PicturesListResponseDto,
    PictureUploadOutcome,
    PictureUsage,
    PictureUsageDto,
    parseDate,
} from '@drevo-web/shared';
import { defer, Observable, of, Subject, throwError } from 'rxjs';
import { catchError, finalize, map, tap } from 'rxjs/operators';

const NOT_EDITABLE_PROBLEM = 'https://drevo-info.ru/problems/picture-not-editable';
const IN_USE_PROBLEM = 'https://drevo-info.ru/problems/picture-in-use';
/** What to tell the reader about a 403, by its problem type. */
const FORBIDDEN_MESSAGES: ReadonlyMap<string, string> = new Map([
    [ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен: изменять иллюстрации нельзя.'],
]);
const UPLOAD_FORBIDDEN_MESSAGES: ReadonlyMap<string, string> = new Map([
    [ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен: добавлять иллюстрации нельзя.'],
]);

function isProblem(error: unknown, type: string): error is HttpErrorResponse {
    return error instanceof HttpErrorResponse && readApiErrorBody(error)?.type === type;
}

/**
 * Domain service for picture-related operations.
 * Maps API DTOs to frontend models.
 */
@Injectable({
    providedIn: 'root',
})
export class PictureService {
    private readonly pictureApiService = inject(PictureApiService);
    private readonly countsInvalidationService = inject(CountsInvalidationService);
    private readonly changedSubject = new Subject<Picture>();
    private readonly requestedSubject = new Subject<number>();
    private readonly _sendingPictures = signal<ReadonlySet<number>>(new Set());

    /** The pictures changed at once, as they are now. A change a moderator approves is not among them. */
    readonly changed$: Observable<Picture> = this.changedSubject.asObservable();
    /** The ids of the pictures a moderator has been asked to change or delete. */
    readonly requested$: Observable<number> = this.requestedSubject.asObservable();
    /** The ids of the pictures with a change or a deletion on its way, which may outlive the page it was sent from. */
    readonly sendingPictures: Signal<ReadonlySet<number>> = this._sendingPictures.asReadonly();

    /**
     * Get paginated list of pictures with optional search
     */
    getPictures(params: PictureListParams = {}): Observable<PictureListResponse> {
        const { query = '', page = 1, pageSize = DEFAULT_PICTURES_PAGE_SIZE } = params;

        return this.pictureApiService
            .getPictures(query, page, pageSize)
            .pipe(map(response => this.mapListResponse(response)));
    }

    /**
     * Get picture by ID
     */
    getPicture(id: number, context?: HttpContext): Observable<Picture> {
        return this.pictureApiService.getPicture(id, context).pipe(map(dto => this.mapPicture(dto)));
    }

    /**
     * Get multiple pictures by IDs in a single request.
     * The ids come from a text somebody is typing, so some name no picture that could be.
     */
    getPicturesBatch(ids: readonly number[]): Observable<PictureBatchResponse> {
        const possibleIds = ids.filter(id => id >= 1 && id <= MAX_PICTURE_ID);
        if (possibleIds.length === 0) {
            return of({ items: [], notFoundIds: ids });
        }

        return this.pictureApiService.getPicturesBatch(possibleIds).pipe(
            map(dtos => {
                const foundIds = new Set(dtos.map(dto => dto.id));
                return {
                    items: dtos.map(dto => this.mapPicture(dto)),
                    notFoundIds: ids.filter(id => !foundIds.has(id)),
                };
            }),
        );
    }

    /**
     * Add a picture. Refusals are outcomes, as in `updatePicture`.
     */
    uploadPicture(file: File, { title, source }: PictureDescription): Observable<PictureUploadOutcome> {
        return this.pictureApiService.uploadPicture(file, { title, source }).pipe(
            map((dto): PictureUploadOutcome => ({ status: 'uploaded', picture: this.mapPicture(dto) })),
            catchError((error: unknown): Observable<PictureUploadOutcome> => {
                const errors = readApiRefusal(error, ['title', 'source', 'file'], UPLOAD_FORBIDDEN_MESSAGES);
                return errors ? of({ status: 'refused', errors }) : throwError(() => error);
            }),
        );
    }

    /**
     * Change the title and the source at once. A change the API refuses is an
     * outcome the page shows, not a failure; anything else still fails the stream.
     */
    updatePicture(id: number, { title, source }: PictureEdit): Observable<PictureEditOutcome> {
        return this.changed(id, this.pictureApiService.updatePicture(id, { title, source }));
    }

    /**
     * Replace the file at once, with the title and the source. Refusals are outcomes, as in `updatePicture`.
     */
    replaceFile(id: number, file: File, { title, source }: PictureEdit): Observable<PictureEditOutcome> {
        return this.changed(id, this.pictureApiService.replaceFile(id, file, { title, source }));
    }

    /**
     * Ask a moderator for new texts, and for a new file when there is one. Refusals are outcomes, as in `updatePicture`.
     */
    requestEdit(id: number, edit: PictureEdit, file?: File): Observable<PictureEditOutcome> {
        const change: PictureChangeRequestDto = file ? { ...edit, type: 'replace', file } : { ...edit, type: 'edit' };
        return this.sending(id, this.pictureApiService.requestChange(id, change)).pipe(
            tap(() => this.requestedSubject.next(id)),
            map((): PictureEditOutcome => ({ status: 'requested' })),
            catchError((error: unknown) => this.refused(error)),
        );
    }

    /**
     * Delete a picture at once. Refusals are outcomes, as in `updatePicture`.
     */
    deletePicture(id: number): Observable<PictureDeletionOutcome> {
        return this.deletion(this.sending(id, this.pictureApiService.deletePicture(id)), 'deleted');
    }

    /**
     * Ask a moderator to delete a picture. Refusals are outcomes, as in `updatePicture`.
     */
    requestDeletion(id: number, reason: string): Observable<PictureDeletionOutcome> {
        return this.deletion(
            this.sending(id, this.pictureApiService.requestChange(id, { type: 'delete', reason })).pipe(
                tap(() => this.requestedSubject.next(id)),
            ),
            'requested',
        );
    }

    /**
     * Get paginated list of pending picture changes
     */
    getPending(page = 1, pageSize = DEFAULT_PICTURES_PAGE_SIZE): Observable<PicturePendingListResponse> {
        return this.pictureApiService.getPending(page, pageSize).pipe(
            map(response => ({
                items: response.items.map(dto => this.mapPicturePending(dto)),
                total: response.total,
                page: response.page,
                pageSize: response.pageSize,
                totalPages: response.totalPages,
            })),
        );
    }

    getPicturePending(pictureId: number, context?: HttpContext): Observable<readonly PicturePending[]> {
        return this.pictureApiService
            .getPicturePending(pictureId, context)
            .pipe(map(dtos => dtos.map(dto => this.mapPicturePending(dto))));
    }

    approvePending(pendingId: number): Observable<PictureDecisionOutcome> {
        return this.decision(this.pictureApiService.approvePending(pendingId));
    }

    /**
     * Turn a request down, as a moderator, or take back one's own.
     */
    withdrawPending(pendingId: number): Observable<PictureDecisionOutcome> {
        return this.decision(this.pictureApiService.withdrawPending(pendingId));
    }

    /**
     * Get the articles and the news that show a picture
     */
    getPictureUsage(pictureId: number): Observable<PictureUsage> {
        return this.pictureApiService.getPictureUsage(pictureId);
    }

    private sending<T>(id: number, answer$: Observable<T>): Observable<T> {
        return defer(() => {
            this._sendingPictures.update(ids => new Set(ids).add(id));
            return answer$;
        }).pipe(finalize(() => this._sendingPictures.update(ids => new Set([...ids].filter(other => other !== id)))));
    }

    private changed(id: number, picture$: Observable<PictureDto>): Observable<PictureEditOutcome> {
        return this.sending(id, picture$).pipe(
            map(dto => this.mapPicture(dto)),
            tap(picture => this.changedSubject.next(picture)),
            map((): PictureEditOutcome => ({ status: 'changed' })),
            catchError((error: unknown): Observable<PictureEditOutcome> =>
                isProblem(error, NOT_EDITABLE_PROBLEM) ? of({ status: 'not-editable' }) : this.refused(error),
            ),
        );
    }

    private deletion(sent$: Observable<unknown>, status: 'deleted' | 'requested'): Observable<PictureDeletionOutcome> {
        return sent$.pipe(
            map((): PictureDeletionOutcome => ({ status })),
            catchError((error: unknown) => this.inUse(error)),
            catchError((error: unknown) => this.refused(error)),
        );
    }

    private decision(sent$: Observable<void>): Observable<PictureDecisionOutcome> {
        return sent$.pipe(
            tap(() => this.countsInvalidationService.invalidate()),
            map((): PictureDecisionOutcome => ({ status: 'done' })),
            catchError((error: unknown) => this.inUse(error)),
        );
    }

    private refused(error: unknown): Observable<PictureRefused> {
        const errors = readApiRefusal(error, ['title', 'source', 'reason'], FORBIDDEN_MESSAGES);
        return errors ? of({ status: 'refused', errors }) : throwError(() => error);
    }

    private inUse(error: unknown): Observable<PictureInUse> {
        if (!isProblem(error, IN_USE_PROBLEM)) {
            return throwError(() => error);
        }
        const { articles, news } = error.error as PictureUsageDto;
        return of({ status: 'in-use', usage: { articles, news } });
    }

    private mapListResponse(response: PicturesListResponseDto): PictureListResponse {
        return {
            items: response.items.map(item => this.mapPicture(item)),
            total: response.total,
            page: response.page,
            pageSize: response.pageSize,
            totalPages: response.totalPages,
        };
    }

    private mapPicture(dto: PictureDto): Picture {
        return {
            id: dto.id,
            title: dto.title,
            source: dto.source ?? undefined,
            highlightedTitle: dto.highlightedTitle ?? undefined,
            user: dto.uploader.name ?? '',
            date: parseDate(dto.uploadedAt),
            width: dto.width,
            height: dto.height,
            imageUrl: dto.imageUrl,
            thumbnailUrl: dto.thumbnailUrl,
            canEdit: dto.canEdit,
        };
    }

    private mapPicturePending(dto: PictureRequestDto): PicturePending {
        return {
            id: dto.id,
            type: dto.type,
            picture: this.mapPicture(dto.picture),
            title: dto.title ?? undefined,
            source: dto.source ?? undefined,
            reason: dto.reason ?? undefined,
            imageUrl: dto.imageUrl ?? undefined,
            requester: { id: dto.requester.id, name: dto.requester.name ?? '' },
            date: parseDate(dto.requestedAt),
        };
    }
}
