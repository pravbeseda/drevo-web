import { environment } from '../../../environments/environment';
import { DEFAULT_PICTURES_PAGE_SIZE, MAX_PICTURES_BATCH_SIZE, MAX_PICTURES_PAGE_SIZE } from './picture.constants';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import {
    ApiResponse,
    PictureChangeSentV1Dto,
    PictureDto,
    PictureEdit,
    PictureRequestDto,
    PictureRequestListResponseDto,
    PicturesListResponseDto,
    PictureUsageDto,
    PictureV1Dto,
    assert,
    assertIsDefined,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Low-level API service for picture-related HTTP requests.
 *
 * The reads go to /api/v2; the writes still go to v1 (#673), whose requests
 * have the same ids.
 *
 * @internal Use PictureService instead
 */
@Injectable({
    providedIn: 'root',
})
export class PictureApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /**
     * Get paginated list of pictures with optional search
     *
     * @param query - Words the title has to hold
     * @param page - Page number (1-based)
     * @param pageSize - Number of items per page
     */
    getPictures(query = '', page = 1, pageSize = DEFAULT_PICTURES_PAGE_SIZE): Observable<PicturesListResponseDto> {
        let params = new HttpParams().set('page', page).set('size', pageSize);

        const trimmedQuery = query.trim();
        if (trimmedQuery) {
            params = params.set('q', trimmedQuery);
        }

        return this.http.get<PicturesListResponseDto>(`${this.apiUrl}/api/v2/pictures`, {
            params,
            withCredentials: true,
        });
    }

    /**
     * Get picture by ID
     *
     * @param id - Picture ID
     */
    getPicture(id: number, context?: HttpContext): Observable<PictureDto> {
        return this.http.get<PictureDto>(`${this.apiUrl}/api/v2/pictures/${id}`, { withCredentials: true, context });
    }

    /**
     * Get multiple pictures by IDs in a single request; one that is not there is left out.
     * From 1 to 50 IDs per request.
     */
    getPicturesBatch(ids: readonly number[]): Observable<readonly PictureDto[]> {
        assert(
            ids.length <= MAX_PICTURES_BATCH_SIZE,
            `getPicturesBatch: ids count ${ids.length} exceeds max ${MAX_PICTURES_BATCH_SIZE}`,
        );

        return this.http
            .get<PicturesListResponseDto>(`${this.apiUrl}/api/v2/pictures`, {
                params: new HttpParams().set('ids', ids.join(',')),
                withCredentials: true,
            })
            .pipe(map(response => response.items));
    }

    /**
     * Update picture title and source (PATCH).
     * A moderator's edit answers the picture; anyone else's goes to a moderator.
     */
    updatePicture(id: number, edit: PictureEdit): Observable<PictureV1Dto | PictureChangeSentV1Dto> {
        return this.http
            .patch<ApiResponse<PictureV1Dto | PictureChangeSentV1Dto>>(
                `${this.apiUrl}/api/pictures/${id}`,
                { pic_title: edit.title, pic_source: edit.source, pp_reason: edit.reason },
                { withCredentials: true },
            )
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Replace picture file, title and source.
     * Answers as `updatePicture` does.
     */
    replaceFile(id: number, file: File, edit: PictureEdit): Observable<PictureV1Dto | PictureChangeSentV1Dto> {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('pic_title', edit.title);
        formData.append('pic_source', edit.source);
        if (edit.reason) {
            formData.append('pp_reason', edit.reason);
        }

        return this.http
            .post<ApiResponse<PictureV1Dto | PictureChangeSentV1Dto>>(
                `${this.apiUrl}/api/pictures/${id}/file`,
                formData,
                {
                    withCredentials: true,
                },
            )
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Delete picture.
     * Answers as `updatePicture` does.
     * May return 409 if an article or a news item shows the picture.
     *
     * @param reason - Why a regular user asks for the deletion; a moderator deletes directly and gives none
     */
    deletePicture(id: number, reason?: string): Observable<PictureV1Dto | PictureChangeSentV1Dto> {
        return this.http
            .delete<ApiResponse<PictureV1Dto | PictureChangeSentV1Dto>>(`${this.apiUrl}/api/pictures/${id}`, {
                body: reason ? { pp_reason: reason } : undefined,
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [409]),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Get a page of the changes that wait for a moderator, the newest first
     */
    getPending(page = 1, pageSize = DEFAULT_PICTURES_PAGE_SIZE): Observable<PictureRequestListResponseDto> {
        return this.http.get<PictureRequestListResponseDto>(`${this.apiUrl}/api/v2/picture-requests`, {
            params: new HttpParams().set('page', page).set('size', pageSize),
            withCredentials: true,
        });
    }

    /**
     * Get the changes to one picture that wait for a moderator
     */
    getPicturePending(pictureId: number): Observable<readonly PictureRequestDto[]> {
        return this.http
            .get<PictureRequestListResponseDto>(`${this.apiUrl}/api/v2/picture-requests`, {
                params: new HttpParams().set('pictureId', pictureId).set('size', MAX_PICTURES_PAGE_SIZE),
                withCredentials: true,
            })
            .pipe(map(response => response.items));
    }

    /**
     * Approve a pending picture change (moderator only)
     */
    approvePending(pendingId: number): Observable<void> {
        return this.http
            .post<ApiResponse<null>>(
                `${this.apiUrl}/api/pictures/pending/${pendingId}/approve`,
                {},
                { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404, 409]) },
            )
            .pipe(map(() => undefined));
    }

    /**
     * Reject a pending picture change (moderator only)
     */
    rejectPending(pendingId: number): Observable<void> {
        return this.http
            .post<ApiResponse<null>>(
                `${this.apiUrl}/api/pictures/pending/${pendingId}/reject`,
                {},
                { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]) },
            )
            .pipe(map(() => undefined));
    }

    /**
     * Cancel own pending picture change
     */
    cancelPending(pendingId: number): Observable<void> {
        return this.http
            .post<ApiResponse<null>>(
                `${this.apiUrl}/api/pictures/pending/${pendingId}/cancel`,
                {},
                { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]) },
            )
            .pipe(map(() => undefined));
    }

    /**
     * Get the articles and the news that show a picture
     */
    getPictureUsage(pictureId: number): Observable<PictureUsageDto> {
        return this.http.get<PictureUsageDto>(`${this.apiUrl}/api/v2/pictures/${pictureId}/usage`, {
            withCredentials: true,
        });
    }
}
