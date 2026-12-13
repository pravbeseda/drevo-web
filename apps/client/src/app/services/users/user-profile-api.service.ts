import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { UserProfileDto } from '@drevo-web/shared';
import { Observable } from 'rxjs';

/**
 * Low-level API service for user profiles, served by Symfony under `/api/v2/`.
 *
 * @internal Use UserProfileService instead
 */
@Injectable({
    providedIn: 'root',
})
export class UserProfileApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    getProfile(login: string, context?: HttpContext): Observable<UserProfileDto> {
        return this.get(`users/${encodeURIComponent(login)}`, context);
    }

    getProfileByName(name: string, context?: HttpContext): Observable<UserProfileDto> {
        return this.get(`users/by-name/${encodeURIComponent(name)}`, context);
    }

    private get(path: string, context: HttpContext | undefined): Observable<UserProfileDto> {
        return this.http.get<UserProfileDto>(`${this.apiUrl}/api/v2/${path}`, { withCredentials: true, context });
    }
}
