import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { PictureApiService } from './picture-api.service';
import { DEFAULT_PICTURES_PAGE_SIZE, MAX_PICTURE_ID } from './picture.constants';
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
    Picture,
    PictureBatchResponse,
    PictureChangeSentV1Dto,
    PictureDto,
    PictureEdit,
    PictureListParams,
    PictureListResponse,
    PicturePending,
    PicturePendingListResponse,
    PictureRequestDto,
    PicturesListResponseDto,
    PictureUsage,
    PictureV1Dto,
    parseDate,
} from '@drevo-web/shared';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';

const MS_PER_SECOND = 1000;

export interface PictureEditResult {
    /** Absent when the change went to a moderator. */
    readonly picture: Picture | undefined;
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
     * Update picture title and source.
     * A moderator's change is made at once; anyone else's goes to a moderator.
     */
    updatePicture(id: number, edit: PictureEdit): Observable<PictureEditResult> {
        return this.pictureApiService.updatePicture(id, edit).pipe(map(dto => this.mapEditResponse(dto)));
    }

    /**
     * Replace picture file, title and source.
     * A moderator's change is made at once; anyone else's goes to a moderator.
     */
    replaceFile(id: number, file: File, edit: PictureEdit): Observable<PictureEditResult> {
        return this.pictureApiService.replaceFile(id, file, edit).pipe(map(dto => this.mapEditResponse(dto)));
    }

    /**
     * Delete picture.
     * A moderator's change is made at once; anyone else's goes to a moderator.
     */
    deletePicture(id: number, reason?: string): Observable<PictureEditResult> {
        return this.pictureApiService.deletePicture(id, reason).pipe(map(dto => this.mapEditResponse(dto)));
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

    getPicturePending(pictureId: number): Observable<readonly PicturePending[]> {
        return this.pictureApiService
            .getPicturePending(pictureId)
            .pipe(map(dtos => dtos.map(dto => this.mapPicturePending(dto))));
    }

    approvePending(pendingId: number): Observable<void> {
        return this.invalidatingCounts(this.pictureApiService.approvePending(pendingId));
    }

    rejectPending(pendingId: number): Observable<void> {
        return this.invalidatingCounts(this.pictureApiService.rejectPending(pendingId));
    }

    cancelPending(pendingId: number): Observable<void> {
        return this.invalidatingCounts(this.pictureApiService.cancelPending(pendingId));
    }

    private invalidatingCounts(decision$: Observable<void>): Observable<void> {
        return decision$.pipe(tap(() => this.countsInvalidationService.invalidate()));
    }

    /**
     * Get the articles and the news that show a picture
     */
    getPictureUsage(pictureId: number): Observable<PictureUsage> {
        return this.pictureApiService.getPictureUsage(pictureId);
    }

    private mapEditResponse(dto: PictureV1Dto | PictureChangeSentV1Dto): PictureEditResult {
        return { picture: 'pending' in dto ? undefined : this.mapPictureV1(dto) };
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
        };
    }

    /** The addresses are the ones /api/v2 gives the same file, so that the browser does not load it twice. */
    private mapPictureV1(dto: PictureV1Dto): Picture {
        const date = parseDate(dto.pic_date);
        const file = `${dto.pic_folder}/${String(dto.pic_id).padStart(6, '0')}.jpg?v=${date.getTime() / MS_PER_SECOND}`;
        return {
            id: dto.pic_id,
            title: dto.pic_title,
            source: dto.pic_source ?? undefined,
            user: dto.pic_user ?? '',
            date,
            width: dto.pic_width,
            height: dto.pic_height,
            imageUrl: `/images/${file}`,
            thumbnailUrl: `/images/thumbs/${file}`,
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
