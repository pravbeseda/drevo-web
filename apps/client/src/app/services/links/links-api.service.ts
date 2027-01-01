import { environment } from '../../../environments/environment';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { LinkCheckRequestDto, LinkCheckResponseDto } from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Low-level API service for links-related HTTP requests.
 *
 * @internal Use LinksService instead
 */
@Injectable({
    providedIn: 'root',
})
export class LinksApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /**
     * Check which links lead to no article
     *
     * @param links - The targets of the links, as they are typed
     * @returns Observable with those of them that lead nowhere
     */
    checkLinks(links: readonly string[]): Observable<readonly string[]> {
        const request: LinkCheckRequestDto = { targets: links };

        return this.http
            .post<LinkCheckResponseDto>(`${this.apiUrl}/api/v2/wiki/link-check`, request, { withCredentials: true })
            .pipe(map(response => response.missing));
    }
}
