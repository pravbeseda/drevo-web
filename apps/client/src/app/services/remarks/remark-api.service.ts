import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { NewRemark, PageKind, RemarkListDto, VERSIONS_SEGMENT } from '@drevo-web/shared';
import { Observable } from 'rxjs';

/**
 * Low-level API service for the remarks on an edit. Every write answers the whole list.
 *
 * What comes of a request is told where it was made, so no failure reaches the error toast.
 *
 * @internal Use RemarkService instead
 */
@Injectable({
    providedIn: 'root',
})
export class RemarkApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /** The remarks on the edit a version belongs to. */
    getList(kind: PageKind, versionId: number): Observable<RemarkListDto> {
        return this.http.get<RemarkListDto>(this.listUrl(kind, versionId), this.options());
    }

    /** The same remark sent twice is one, so a request can be repeated after a lost answer. */
    add(kind: PageKind, versionId: number, remark: NewRemark): Observable<RemarkListDto> {
        return this.http.post<RemarkListDto>(this.listUrl(kind, versionId), remark, this.options());
    }

    delete(id: number): Observable<RemarkListDto> {
        return this.http.delete<RemarkListDto>(`${this.apiUrl}/api/v2/edit-remarks/${id}`, this.options());
    }

    private listUrl(kind: PageKind, versionId: number): string {
        return `${this.apiUrl}/api/v2/${VERSIONS_SEGMENT[kind]}/${versionId}/remarks`;
    }

    private options(): { readonly withCredentials: true; readonly context: HttpContext } {
        return { withCredentials: true, context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true) };
    }
}
