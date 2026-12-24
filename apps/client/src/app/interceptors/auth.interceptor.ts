import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth/auth.service';
import { CsrfService } from '../services/auth/csrf.service';
import {
    HttpInterceptor,
    HttpRequest,
    HttpHandler,
    HttpEvent,
    HttpErrorResponse,
    HttpContextToken,
    HTTP_INTERCEPTORS,
} from '@angular/common/http';
import { Injectable, inject, Injector } from '@angular/core';
import { LoggerService, readApiErrorBody } from '@drevo-web/core';
import { Observable, throwError, timer } from 'rxjs';
import { catchError, filter, finalize, retry, shareReplay, switchMap, take } from 'rxjs/operators';

const STATE_CHANGING_METHODS = ['POST', 'PUT', 'DELETE', 'PATCH'];
const CSRF_ENDPOINTS = ['/api/auth/csrf'];
const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/logout'];
const AUTH_CHECK_ENDPOINT = '/api/auth/me';
const API_V2_PREFIX = '/api/v2/';
const UNANSWERED_RETRY_COUNT = 3;
const UNANSWERED_RETRY_DELAY_MS = 500;

// Internal request marker to prevent infinite CSRF retry loops without affecting CORS preflight
export const CSRF_ALREADY_RETRIED = new HttpContextToken<boolean>(() => false);

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
    private readonly apiUrl = environment.apiUrl;
    private readonly injector = inject(Injector);
    private readonly csrfService = inject(CsrfService);
    private readonly logger = inject(LoggerService).withContext('AuthInterceptor');

    // Lazy-loaded to avoid circular dependency (AuthService -> HttpClient -> HTTP_INTERCEPTORS)
    private _authService: AuthService | undefined;
    private get authService(): AuthService {
        if (!this._authService) {
            this._authService = this.injector.get(AuthService);
        }
        return this._authService;
    }

    // Shared observable for token refresh to handle concurrent CSRF failures
    private refreshingToken$: Observable<string> | undefined;

    intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
        // Only intercept API requests
        if (!this.isApiRequest(request.url)) {
            return next.handle(request);
        }

        // Skip CSRF token endpoint
        if (this.isCsrfEndpoint(request.url)) {
            return this.sendUntilAnswered(this.addCredentials(request), next);
        }

        // Add credentials to all API requests
        request = this.addCredentials(request);

        // For GET requests, just add credentials
        if (!this.isStateChangingMethod(request.method)) {
            const response$ = this.matchesEndpoint(request.url, AUTH_CHECK_ENDPOINT)
                ? this.sendUntilAnswered(request, next)
                : next.handle(request);
            return response$.pipe(catchError((error: HttpErrorResponse) => this.handleError(error, request, next)));
        }

        // v2 takes no CSRF token: it trusts the Origin and a header another site's form cannot send
        if (this.getUrlPath(request.url).startsWith(API_V2_PREFIX)) {
            const markedRequest = request.clone({ setHeaders: { 'X-Requested-With': 'XMLHttpRequest' } });
            return next
                .handle(markedRequest)
                .pipe(catchError((error: HttpErrorResponse) => this.handleError(error, request, next)));
        }

        // For auth endpoints (login/logout), add CSRF directly without waiting
        if (this.isAuthEndpoint(request.url)) {
            return this.addCsrfAndSend(request, next);
        }

        // For other state-changing requests, wait for auth operations to complete
        // This prevents race conditions where requests use outdated CSRF tokens
        return this.authService.isAuthOperationInProgress$.pipe(
            filter(inProgress => !inProgress),
            take(1),
            switchMap(() => this.addCsrfAndSend(request, next)),
        );
    }

    /**
     * For the two requests every page opens with. A session check that fails makes a guest of the
     * reader, and the guard sends them to the login form; one that got no answer says nothing about
     * the session, so it is asked again first. The error toast sits outside this interceptor and sees
     * only the last failure.
     */
    private sendUntilAnswered(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
        return next.handle(request).pipe(
            retry({
                count: UNANSWERED_RETRY_COUNT,
                delay: (error: unknown) => {
                    if (!(error instanceof HttpErrorResponse) || error.status !== 0) {
                        return throwError(() => error);
                    }
                    this.logger.info('No answer, asking again', { url: request.url });
                    return timer(UNANSWERED_RETRY_DELAY_MS);
                },
            }),
        );
    }

    private addCsrfAndSend(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
        return this.csrfService.getCsrfToken().pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to get CSRF token', error);
                return throwError(() => error);
            }),
            switchMap(csrfToken => {
                const csrfRequest = request.clone({
                    setHeaders: {
                        'X-CSRF-Token': csrfToken,
                    },
                });
                return next
                    .handle(csrfRequest)
                    .pipe(catchError((error: HttpErrorResponse) => this.handleError(error, request, next)));
            }),
        );
    }

    private handleError(
        error: HttpErrorResponse,
        request: HttpRequest<unknown>,
        next: HttpHandler,
    ): Observable<HttpEvent<unknown>> {
        // Handle 401 Unauthorized - redirect to login
        if (error.status === 401 && !this.isAuthCheckOrLoginEndpoint(request.url)) {
            this.authService.handleUnauthorized();
            return throwError(() => error);
        }

        // Handle 403 CSRF validation failed - retry with new token (once only)
        // Uses shared observable to coordinate concurrent refresh attempts
        if (
            error.status === 403 &&
            readApiErrorBody(error)?.errorCode === 'CSRF_VALIDATION_FAILED' &&
            this.isStateChangingMethod(request.method) &&
            !request.context.get(CSRF_ALREADY_RETRIED) // Prevent infinite retry loops
        ) {
            // If no refresh is in progress, start one with shareReplay
            // so all concurrent failures share the same token refresh
            if (!this.refreshingToken$) {
                this.refreshingToken$ = this.csrfService.refreshCsrfToken().pipe(
                    shareReplay(1),
                    finalize(() => {
                        this.refreshingToken$ = undefined;
                    }),
                );
            }

            return this.refreshingToken$.pipe(
                switchMap(newToken => {
                    const retryRequest = request.clone({
                        context: request.context.set(CSRF_ALREADY_RETRIED, true),
                        setHeaders: {
                            'X-CSRF-Token': newToken,
                        },
                        withCredentials: true,
                    });
                    return next.handle(retryRequest);
                }),
                catchError((retryError: unknown) => {
                    this.logger.error('CSRF retry request failed', {
                        originalError: error,
                        retryError,
                    });
                    return throwError(() => error); // keep returning original error
                }),
            );
        }

        return throwError(() => error);
    }

    private addCredentials(request: HttpRequest<unknown>): HttpRequest<unknown> {
        return request.clone({
            withCredentials: true,
        });
    }

    private isApiRequest(url: string): boolean {
        // Check for relative API paths (works in all environments)
        if (url.startsWith('/api/')) {
            return true;
        }
        // Check for absolute API URL (only if apiUrl is configured)
        if (this.apiUrl && url.startsWith(this.apiUrl)) {
            return true;
        }
        return false;
    }

    private isStateChangingMethod(method: string): boolean {
        return STATE_CHANGING_METHODS.includes(method.toUpperCase());
    }

    /**
     * Extract URL path without query string and fragment
     */
    private getUrlPath(url: string): string {
        try {
            // Handle both absolute and relative URLs
            const urlObj = new URL(url, 'https://dummy');
            return urlObj.pathname;
        } catch {
            // Fallback: remove query string and fragment manually
            return url.split('?')[0].split('#')[0];
        }
    }

    /**
     * Check if URL path matches endpoint exactly or ends with it
     * This prevents false positives like /api/auth/csrf-test matching /api/auth/csrf
     */
    private matchesEndpoint(url: string, endpoint: string): boolean {
        const path = this.getUrlPath(url);
        // Check exact match or if path ends with the endpoint
        return path === endpoint || path.endsWith(endpoint);
    }

    private isCsrfEndpoint(url: string): boolean {
        return CSRF_ENDPOINTS.some(endpoint => this.matchesEndpoint(url, endpoint));
    }

    private isAuthEndpoint(url: string): boolean {
        return AUTH_ENDPOINTS.some(endpoint => this.matchesEndpoint(url, endpoint));
    }

    private isAuthCheckOrLoginEndpoint(url: string): boolean {
        return this.isAuthEndpoint(url) || this.matchesEndpoint(url, AUTH_CHECK_ENDPOINT);
    }
}

export const authInterceptorProvider = {
    provide: HTTP_INTERCEPTORS,
    useClass: AuthInterceptor,
    multi: true,
};
