import { LoggerService } from '../logging/logger.service';
import { readApiErrorBody } from './api-error-body';
import {
    HTTP_INTERCEPTORS,
    HttpErrorResponse,
    HttpEvent,
    HttpHandler,
    HttpInterceptor,
    HttpRequest,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, retry, throwError, timer } from 'rxjs';

/**
 * The RFC 9457 `type` of the 503 Symfony's firewall answers when it could not ask Yii
 * who the reader is. The reader is still signed in, and nothing of the request ran.
 */
export const LOGIN_UNAVAILABLE_PROBLEM = 'https://drevo-info.ru/problems/login-unavailable';

const SERVICE_UNAVAILABLE = 503;
const MS_PER_SECOND = 1000;
/** As long as the bridge asks to wait today; a reader sees a spinner no longer than this. */
const MAX_RETRY_DELAY_MS = 5 * MS_PER_SECOND;
const SECONDS_PATTERN = /^\d+$/;

function isLoginUnavailable(error: unknown): error is HttpErrorResponse {
    return (
        error instanceof HttpErrorResponse &&
        error.status === SERVICE_UNAVAILABLE &&
        readApiErrorBody(error)?.type === LOGIN_UNAVAILABLE_PROBLEM
    );
}

/** `Retry-After` in seconds, capped; the cap stands in for a missing value or an HTTP date. */
function retryDelayMs(error: HttpErrorResponse): number {
    const retryAfter = error.headers.get('Retry-After') ?? '';
    return SECONDS_PATTERN.test(retryAfter)
        ? Math.min(Number(retryAfter) * MS_PER_SECOND, MAX_RETRY_DELAY_MS)
        : MAX_RETRY_DELAY_MS;
}

/**
 * Asks once more, after `Retry-After`, when the login bridge could not tell who the reader
 * is — the one failure of `/api/v2/` the backend marks as passing. The firewall answers it
 * before any controller runs, so a write is as safe to repeat as a read. A second failure
 * goes on to the caller and the error toast as usual.
 */
@Injectable()
export class LoginUnavailableRetryInterceptor implements HttpInterceptor {
    private readonly logger = inject(LoggerService).withContext('LoginUnavailableRetryInterceptor');

    intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
        return next.handle(request).pipe(
            retry({
                count: 1,
                delay: (error: unknown) => {
                    if (!isLoginUnavailable(error)) return throwError(() => error);
                    const delayMs = retryDelayMs(error);
                    this.logger.warn('Login unavailable, retrying', { url: request.url, delayMs });
                    return timer(delayMs);
                },
            }),
        );
    }
}

/** Register it inside `errorNotificationInterceptorProvider`, so a recovered failure shows no toast. */
export const loginUnavailableRetryInterceptorProvider = {
    provide: HTTP_INTERCEPTORS,
    useClass: LoginUnavailableRetryInterceptor,
    multi: true,
};
