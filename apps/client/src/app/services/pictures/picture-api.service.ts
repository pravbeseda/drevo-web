import { environment } from '../../../environments/environment';
import { DEFAULT_PICTURES_PAGE_SIZE, MAX_PICTURES_BATCH_SIZE, MAX_PICTURES_PAGE_SIZE } from './picture.constants';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    PictureChangeRequestDto,
    PictureDto,
    PictureRequestDto,
    PictureRequestListResponseDto,
    PicturesListResponseDto,
    PictureTextsDto,
    PictureUsageDto,
    assert,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Low-level API service for picture-related HTTP requests.
 *
 * No failure of a write reaches the error toast: whoever sends it says what came of it.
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
     * Add a picture. It is shown at once, without a moderator.
     */
    uploadPicture(file: File, texts: PictureTextsDto): Observable<PictureDto> {
        return this.http.post<PictureDto>(
            `${this.apiUrl}/api/v2/pictures`,
            this.toFormData({ ...texts, file }),
            this.writeOptions(),
        );
    }

    /**
     * Change the title and the source at once. A moderator may do it to any picture, an uploader to their own for 24 hours.
     */
    updatePicture(id: number, texts: PictureTextsDto): Observable<PictureDto> {
        return this.http.patch<PictureDto>(`${this.apiUrl}/api/v2/pictures/${id}`, texts, this.writeOptions());
    }

    /**
     * Replace the file at once, with the title and the source (moderator only)
     */
    replaceFile(id: number, file: File, texts: PictureTextsDto): Observable<PictureDto> {
        return this.http.post<PictureDto>(
            `${this.apiUrl}/api/v2/pictures/${id}/file`,
            this.toFormData({ ...texts, file }),
            this.writeOptions(),
        );
    }

    /**
     * Delete at once a picture that no page shows (moderator only)
     */
    deletePicture(id: number): Observable<void> {
        return this.http.delete<void>(`${this.apiUrl}/api/v2/pictures/${id}`, this.writeOptions());
    }

    /**
     * Ask a moderator for a change. It takes the place of the reader's earlier request about the picture.
     */
    requestChange(id: number, request: PictureChangeRequestDto): Observable<PictureRequestDto> {
        return this.http.post<PictureRequestDto>(
            `${this.apiUrl}/api/v2/pictures/${id}/requests`,
            this.toFormData({ ...request }),
            this.writeOptions(),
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
    getPicturePending(pictureId: number, context?: HttpContext): Observable<readonly PictureRequestDto[]> {
        return this.http
            .get<PictureRequestListResponseDto>(`${this.apiUrl}/api/v2/picture-requests`, {
                params: new HttpParams().set('pictureId', pictureId).set('size', MAX_PICTURES_PAGE_SIZE),
                withCredentials: true,
                context,
            })
            .pipe(map(response => response.items));
    }

    /**
     * Do what a request asks for (moderator only)
     */
    approvePending(pendingId: number): Observable<void> {
        return this.http.post<void>(
            `${this.apiUrl}/api/v2/picture-requests/${pendingId}/approval`,
            {},
            this.writeOptions(),
        );
    }

    /**
     * Turn a request down, as a moderator, or take back one's own
     */
    withdrawPending(pendingId: number): Observable<void> {
        return this.http.delete<void>(`${this.apiUrl}/api/v2/picture-requests/${pendingId}`, this.writeOptions());
    }

    /**
     * Get the articles and the news that show a picture
     */
    getPictureUsage(pictureId: number): Observable<PictureUsageDto> {
        return this.http.get<PictureUsageDto>(`${this.apiUrl}/api/v2/pictures/${pictureId}/usage`, {
            withCredentials: true,
        });
    }

    private writeOptions(): { readonly withCredentials: boolean; readonly context: HttpContext } {
        return { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true) };
    }

    /** A field without a value is left out. */
    private toFormData(fields: Readonly<Record<string, string | File | undefined>>): FormData {
        const formData = new FormData();
        Object.entries(fields).forEach(([name, value]) => {
            if (value !== undefined) {
                formData.append(name, value);
            }
        });
        return formData;
    }
}
