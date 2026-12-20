import { environment } from '../../../environments/environment';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, Injector, PLATFORM_ID, inject } from '@angular/core';
import { LoggerService, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { CsrfResponse } from '@drevo-web/shared';
import { EMPTY, Observable, of, throwError } from 'rxjs';
import { map, catchError, tap, timeout, retry, shareReplay } from 'rxjs/operators';

const CSRF_TIMEOUT_MS = 10000;
const CSRF_RETRY_COUNT = 3;

/**
 * Separate service for CSRF token management to avoid circular dependency
 * between AuthInterceptor and AuthService.
 *
 * Uses Injector to lazily retrieve HttpClient, breaking the circular dependency:
 * HttpClient → AuthInterceptor → CsrfService → HttpClient
 */
@Injectable({
    providedIn: 'root',
})
export class CsrfService {
    private readonly apiUrl = environment.apiUrl;
    private readonly platformId = inject(PLATFORM_ID);
    private readonly isBrowser = isPlatformBrowser(this.platformId);
    private readonly logger = inject(LoggerService).withContext('CsrfService');
    private readonly injector = inject(Injector);

    private csrfToken: string | undefined;
    private fetchInProgress$: Observable<string> | undefined;
    private _httpClient: HttpClient | undefined;

    /**
     * Lazily get HttpClient to avoid circular dependency
     */
    private get httpClient(): HttpClient {
        if (!this._httpClient) {
            this._httpClient = this.injector.get(HttpClient);
        }
        return this._httpClient;
    }

    getCsrfToken(): Observable<string> {
        if (this.csrfToken) {
            return of(this.csrfToken);
        }

        if (this.fetchInProgress$) {
            return this.fetchInProgress$;
        }

        return this.fetchCsrfToken();
    }

    initCsrfToken(): void {
        if (!this.isBrowser || this.csrfToken || this.fetchInProgress$) {
            return;
        }
        // No toast and no error: fetchCsrfToken has logged the failure, and the next request that needs
        // a token fetches it again
        this.fetchCsrfToken(new HttpContext().set(SKIP_ERROR_NOTIFICATION, true))
            .pipe(catchError(() => EMPTY))
            .subscribe();
    }

    private fetchCsrfToken(context?: HttpContext): Observable<string> {
        this.fetchInProgress$ = this.httpClient
            .get<CsrfResponse>(`${this.apiUrl}/api/auth/csrf`, {
                withCredentials: true,
                context,
            })
            .pipe(
                timeout(CSRF_TIMEOUT_MS),
                retry(CSRF_RETRY_COUNT),
                map(response => {
                    if (response.success && response.data?.csrfToken) {
                        return response.data.csrfToken;
                    }
                    throw new Error('Invalid CSRF response');
                }),
                tap(token => {
                    this.csrfToken = token;
                    this.fetchInProgress$ = undefined;
                }),
                catchError((error: unknown) => {
                    this.logger.error('Failed to fetch CSRF token', error);
                    this.fetchInProgress$ = undefined;
                    return throwError(() => error);
                }),
                shareReplay(1),
            );

        return this.fetchInProgress$;
    }

    refreshCsrfToken(): Observable<string> {
        this.clearToken();
        return this.fetchCsrfToken();
    }

    updateCsrfToken(token: string): void {
        this.csrfToken = token;
    }

    private clearToken(): void {
        this.csrfToken = undefined;
        this.fetchInProgress$ = undefined;
    }
}
