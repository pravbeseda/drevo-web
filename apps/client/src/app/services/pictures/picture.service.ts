import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { PictureApiService } from './picture-api.service';
import { DEFAULT_PICTURES_PAGE_SIZE } from './picture.constants';
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
    Picture,
    PictureArticle,
    PictureArticleDto,
    PictureBatchResponse,
    PictureDto,
    PictureEdit,
    PictureListParams,
    PictureListResponse,
    PicturePending,
    PicturePendingDto,
    PicturePendingListResponse,
    PicturesListResponseDto,
    parseDate,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';

export interface PictureEditResult {
    readonly picture: Picture | undefined;
    readonly pending: PicturePending | undefined;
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
     * Get multiple pictures by IDs in a single request
     */
    getPicturesBatch(ids: readonly number[]): Observable<PictureBatchResponse> {
        return this.pictureApiService.getPicturesBatch(ids).pipe(
            map(response => ({
                items: response.items.map(dto => this.mapPicture(dto)),
                notFoundIds: response.notFound,
            })),
        );
    }

    /**
     * Update picture title and source.
     * Returns picture for moderators, pending for regular users.
     */
    updatePicture(id: number, edit: PictureEdit): Observable<PictureEditResult> {
        return this.pictureApiService.updatePicture(id, edit).pipe(map(dto => this.mapEditResponse(dto)));
    }

    /**
     * Replace picture file, title and source.
     * Returns picture for moderators, pending for regular users.
     */
    replaceFile(id: number, file: File, edit: PictureEdit): Observable<PictureEditResult> {
        return this.pictureApiService.replaceFile(id, file, edit).pipe(map(dto => this.mapEditResponse(dto)));
    }

    /**
     * Delete picture.
     * Returns picture for moderators, pending for regular users.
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
     * Get articles that use a specific picture
     */
    getPictureArticles(pictureId: number): Observable<readonly PictureArticle[]> {
        return this.pictureApiService
            .getPictureArticles(pictureId)
            .pipe(map(dtos => dtos.map(dto => this.mapPictureArticle(dto))));
    }

    private mapEditResponse(dto: PictureDto | PicturePendingDto): PictureEditResult {
        if (this.isPendingDto(dto)) {
            return { picture: undefined, pending: this.mapPicturePending(dto) };
        }
        return { picture: this.mapPicture(dto), pending: undefined };
    }

    private isPendingDto(dto: PictureDto | PicturePendingDto): dto is PicturePendingDto {
        return 'pending' in dto;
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
            id: dto.pic_id,
            folder: dto.pic_folder,
            title: dto.pic_title,
            source: dto.pic_source ?? undefined,
            highlightedTitle: dto.highlightedTitle,
            user: dto.pic_user,
            date: parseDate(dto.pic_date),
            width: dto.pic_width ?? undefined,
            height: dto.pic_height ?? undefined,
            ...this.fileUrls(dto.pic_id, dto.pic_folder, dto.pic_date),
        };
    }

    /** `/images` is served immutable, so a URL must change whenever the picture's file does. */
    private fileUrls(id: number, folder: string, date: string): Pick<Picture, 'imageUrl' | 'thumbnailUrl'> {
        const file = `${folder}/${String(id).padStart(6, '0')}.jpg?v=${parseDate(date).getTime()}`;
        return {
            imageUrl: `/images/${file}`,
            thumbnailUrl: `/images/thumbs/${file}`,
        };
    }

    private mapPictureArticle(dto: PictureArticleDto): PictureArticle {
        return {
            id: dto.id,
            title: dto.title,
        };
    }

    private mapPicturePending(dto: PicturePendingDto): PicturePending {
        const hasPendingFile = dto.pp_type === 'edit_file' || dto.pp_type === 'edit_both';
        const current =
            dto.pic_folder && dto.pic_date ? this.fileUrls(dto.pp_pic_id, dto.pic_folder, dto.pic_date) : undefined;
        return {
            id: dto.pp_id,
            pictureId: dto.pp_pic_id,
            pendingType: dto.pp_type,
            title: dto.pp_title ?? undefined,
            source: dto.pp_source ?? undefined,
            reason: dto.pp_reason ?? undefined,
            width: dto.pp_width ?? undefined,
            height: dto.pp_height ?? undefined,
            user: dto.pp_user,
            date: parseDate(dto.pp_date),
            currentTitle: dto.pic_title,
            currentSource: dto.pic_source ?? undefined,
            currentThumbnailUrl: current?.thumbnailUrl,
            currentWidth: dto.pic_width ?? undefined,
            currentHeight: dto.pic_height ?? undefined,
            pendingImageUrl: hasPendingFile ? `/images/pending/${dto.pp_pic_id}_pp${dto.pp_id}.jpg` : undefined,
            isPictureDeleted: dto.pic_deleted,
        };
    }
}
