import { HttpRequest, HttpHandler, HttpResponse, HttpErrorResponse, HttpContext } from '@angular/common/http';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of, throwError, Subject, BehaviorSubject, defer } from 'rxjs';
import { take } from 'rxjs/operators';
import { LoggerService, readApiErrorBody } from '@drevo-web/core';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { AuthService } from '../services/auth/auth.service';
import { CsrfService } from '../services/auth/csrf.service';
import { AuthInterceptor, authInterceptorProvider, CSRF_ALREADY_RETRIED } from './auth.interceptor';

jest.mock('../../environments/environment', () => ({
    environment: { apiUrl: 'http://test-api' },
}));

describe('AuthInterceptor', () => {
    let spectator: SpectatorService<AuthInterceptor>;
    let authService: jest.Mocked<AuthService>;
    let csrfService: jest.Mocked<CsrfService>;
    let loggerService: MockLoggerService;
    let mockHandler: jest.Mocked<HttpHandler>;
    let authOperationInProgress$: BehaviorSubject<boolean>;

    const createService = createServiceFactory({
        service: AuthInterceptor,
        providers: [mockLoggerProvider()],
        mocks: [AuthService, CsrfService],
    });

    const createMockHandler = (response: unknown = { success: true }) => ({
        handle: jest.fn().mockReturnValue(of(new HttpResponse({ body: response }))),
    });

    const createErrorHandler = (status: number, error: unknown = {}) => ({
        handle: jest.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status, error }))),
    });

    beforeEach(() => {
        spectator = createService();
        authService = spectator.inject(AuthService);
        csrfService = spectator.inject(CsrfService);
        loggerService = spectator.inject(LoggerService) as unknown as MockLoggerService;
        mockHandler = createMockHandler();

        // Default mocks
        authOperationInProgress$ = new BehaviorSubject<boolean>(false);
        Object.defineProperty(authService, 'isAuthOperationInProgress$', {
            get: () => authOperationInProgress$.asObservable(),
        });
        csrfService.getCsrfToken.mockReturnValue(of('test-csrf-token'));
        csrfService.refreshCsrfToken.mockReturnValue(of('new-csrf-token'));
    });

    describe('Non-API requests', () => {
        it('should pass through non-API requests without modification', done => {
            const request = new HttpRequest('GET', 'https://external-site.com/data');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    expect(mockHandler.handle).toHaveBeenCalledWith(request);
                    // Request should not be modified
                    const passedRequest = mockHandler.handle.mock.calls[0][0];
                    expect(passedRequest.withCredentials).toBe(false);
                    done();
                },
            });
        });
    });

    describe('API requests - credentials', () => {
        it('should add withCredentials to API requests starting with apiUrl', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/users');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.withCredentials).toBe(true);
                    done();
                },
            });
        });

        it('should add withCredentials to API requests starting with /api/', done => {
            const request = new HttpRequest('GET', '/api/users');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.withCredentials).toBe(true);
                    done();
                },
            });
        });
    });

    describe('CSRF endpoint', () => {
        it('should skip CSRF token for /api/auth/csrf endpoint', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/auth/csrf');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.withCredentials).toBe(true);
                    expect(passedRequest.headers.has('X-CSRF-Token')).toBe(false);
                    expect(csrfService.getCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should skip CSRF token for POST to /api/auth/csrf endpoint', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/auth/csrf', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.headers.has('X-CSRF-Token')).toBe(false);
                    expect(csrfService.getCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should NOT match CSRF endpoint for similar URLs like /api/auth/csrf-test', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/auth/csrf-test', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    // This should NOT be treated as CSRF endpoint, so CSRF token should be added
                    expect(csrfService.getCsrfToken).toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should NOT match CSRF endpoint for URLs with /api/auth/csrf as prefix', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/auth/csrf/something', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    // This should NOT be treated as CSRF endpoint
                    expect(csrfService.getCsrfToken).toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should skip CSRF token for /api/auth/csrf with query parameters', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/auth/csrf?timestamp=123');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    // Should still match CSRF endpoint even with query params
                    expect(csrfService.getCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('Auth endpoints (login/logout)', () => {
        it('should add CSRF token for login without waiting for auth operation', done => {
            // Start with auth operation in progress
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/auth/login', {
                username: 'test',
                password: 'test',
            });

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.headers.get('X-CSRF-Token')).toBe('test-csrf-token');
                    expect(passedRequest.withCredentials).toBe(true);
                    done();
                },
            });
        });

        it('should add CSRF token for logout without waiting for auth operation', done => {
            // Start with auth operation in progress
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/auth/logout', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.headers.get('X-CSRF-Token')).toBe('test-csrf-token');
                    expect(passedRequest.withCredentials).toBe(true);
                    done();
                },
            });
        });

        it('should NOT match auth endpoint for similar URLs like /api/auth/login-test', done => {
            // Auth operation in progress - if it's NOT an auth endpoint, it should wait
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/auth/login-test', {});

            let requestCompleted = false;
            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    requestCompleted = true;
                    done();
                },
            });

            // Request should NOT have been sent yet because it's not an auth endpoint
            // and auth operation is in progress
            expect(mockHandler.handle).not.toHaveBeenCalled();
            expect(requestCompleted).toBe(false);

            // Complete the auth operation
            authOperationInProgress$.next(false);
        });

        it('should NOT match auth endpoint for URLs with /api/auth/logout as prefix', done => {
            // Auth operation in progress - if it's NOT an auth endpoint, it should wait
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/auth/logout/session', {});

            let requestCompleted = false;
            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    requestCompleted = true;
                    done();
                },
            });

            // Request should NOT have been sent yet
            expect(mockHandler.handle).not.toHaveBeenCalled();
            expect(requestCompleted).toBe(false);

            // Complete the auth operation
            authOperationInProgress$.next(false);
        });

        it('should match auth endpoint for login with query parameters', done => {
            // Auth operation in progress - auth endpoints should NOT wait
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/auth/login?redirect=/dashboard', {
                username: 'test',
                password: 'test',
            });

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    // Should match auth endpoint even with query params, so no waiting
                    expect(mockHandler.handle).toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('GET requests', () => {
        it('should not add CSRF token for GET requests', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/users');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                    expect(passedRequest.headers.has('X-CSRF-Token')).toBe(false);
                    expect(csrfService.getCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('State-changing requests (POST, PUT, DELETE, PATCH)', () => {
        const methods = ['POST', 'PUT', 'DELETE', 'PATCH'] as const;

        methods.forEach(method => {
            it(`should add CSRF token for ${method} requests`, done => {
                const request = new HttpRequest(method, 'http://test-api/api/resource', {});

                spectator.service.intercept(request, mockHandler).subscribe({
                    next: () => {
                        const passedRequest = mockHandler.handle.mock.calls[0][0] as HttpRequest<unknown>;
                        expect(passedRequest.headers.get('X-CSRF-Token')).toBe('test-csrf-token');
                        expect(csrfService.getCsrfToken).toHaveBeenCalled();
                        done();
                    },
                });
            });
        });

        it('should handle lowercase method names', done => {
            const request = new HttpRequest('post' as 'POST', 'http://test-api/api/resource', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    expect(csrfService.getCsrfToken).toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('Writes to /api/v2/', () => {
        const sentRequest = () => mockHandler.handle.mock.calls[0][0];

        it.each([
            ['POST', 'http://test-api/api/v2/forum/topics'],
            ['PUT', '/api/v2/forum/topics/42/read'],
        ] as const)('should send %s with X-Requested-With and no CSRF token', (method, url) => {
            spectator.service.intercept(new HttpRequest(method, url, {}), mockHandler).subscribe();

            expect(sentRequest().headers.has('X-Requested-With')).toBe(true);
            expect(sentRequest().headers.has('X-CSRF-Token')).toBe(false);
            expect(sentRequest().withCredentials).toBe(true);
            expect(csrfService.getCsrfToken).not.toHaveBeenCalled();
        });

        it('should not wait for a login or a logout, which only change the CSRF token', () => {
            authOperationInProgress$.next(true);

            spectator.service.intercept(new HttpRequest('POST', '/api/v2/forum/topics', {}), mockHandler).subscribe();

            expect(mockHandler.handle).toHaveBeenCalledTimes(1);
        });

        it.each([
            ['a read of v2', new HttpRequest('GET', '/api/v2/forum/topics')],
            ['a write to v1', new HttpRequest('POST', '/api/articles', {})],
            ['an address that only mentions v2', new HttpRequest('POST', '/api/articles?from=/api/v2/', {})],
        ])('should not mark %s, which would cost it a CORS preflight or its token', (_case, request) => {
            spectator.service.intercept(request, mockHandler).subscribe();

            expect(sentRequest().headers.has('X-Requested-With')).toBe(false);
        });

        it('should send a reader whose session ended to the login form', () => {
            authService.handleUnauthorized = jest.fn();
            const request = new HttpRequest('POST', '/api/v2/forum/topics', {});

            spectator.service.intercept(request, createErrorHandler(401)).subscribe({ error: () => undefined });

            expect(authService.handleUnauthorized).toHaveBeenCalled();
        });
    });

    describe('Auth operation queuing', () => {
        it('should wait for auth operation to complete before sending state-changing request', done => {
            // Start with auth operation in progress
            authOperationInProgress$.next(true);

            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});

            let requestCompleted = false;
            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    requestCompleted = true;
                    // Request should only complete after auth operation finishes
                    expect(mockHandler.handle).toHaveBeenCalled();
                    done();
                },
            });

            // Request should not have been sent yet
            expect(mockHandler.handle).not.toHaveBeenCalled();
            expect(requestCompleted).toBe(false);

            // Complete the auth operation
            authOperationInProgress$.next(false);
        });

        it('should send request immediately when no auth operation is in progress', done => {
            // Auth operation not in progress
            authOperationInProgress$.next(false);

            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    expect(mockHandler.handle).toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should not queue GET requests during auth operation', done => {
            // Auth operation in progress
            authOperationInProgress$.next(true);

            const request = new HttpRequest('GET', 'http://test-api/api/users');

            spectator.service.intercept(request, mockHandler).subscribe({
                next: () => {
                    // GET request should be sent immediately
                    expect(mockHandler.handle).toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('CSRF token fetch failure', () => {
        it('should propagate error when CSRF token fetch fails', done => {
            const tokenError = new Error('Network error');
            csrfService.getCsrfToken.mockReturnValue(throwError(() => tokenError));
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});

            spectator.service.intercept(request, mockHandler).subscribe({
                error: (error: unknown) => {
                    expect(error).toBe(tokenError);
                    expect(loggerService.mockLogger.error).toHaveBeenCalledWith('Failed to get CSRF token', tokenError);
                    done();
                },
            });
        });

        it('should not log token fetch failure when request fails after token was added', done => {
            const requestError = new HttpErrorResponse({ status: 500, error: { error: 'Server error' } });
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});
            const handler = {
                handle: jest.fn().mockReturnValue(throwError(() => requestError)),
            };

            spectator.service.intercept(request, handler).subscribe({
                error: (error: unknown) => {
                    expect(error).toBe(requestError);
                    expect(loggerService.mockLogger.error).not.toHaveBeenCalledWith(
                        'Failed to get CSRF token',
                        expect.anything(),
                    );
                    done();
                },
            });
        });
    });

    describe('CSRF validation failure (403) - single request', () => {
        it('should retry request with refreshed token on CSRF validation failure', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});

            let callCount = 0;
            const handler: HttpHandler = {
                handle: jest.fn().mockImplementation((_req: HttpRequest<unknown>) => {
                    callCount++;
                    if (callCount === 1) {
                        // First call - CSRF error
                        return throwError(
                            () =>
                                new HttpErrorResponse({
                                    status: 403,
                                    error: {
                                        errorCode: 'CSRF_VALIDATION_FAILED',
                                    },
                                }),
                        );
                    }
                    // Second call - success
                    return of(new HttpResponse({ body: { success: true } }));
                }),
            };

            spectator.service.intercept(request, handler).subscribe({
                next: _response => {
                    expect(csrfService.refreshCsrfToken).toHaveBeenCalled();
                    expect(handler.handle).toHaveBeenCalledTimes(2);

                    // Verify second request has new token
                    const retryRequest = (handler.handle as jest.Mock<unknown, [HttpRequest<unknown>]>).mock
                        .calls[1][0];
                    expect(retryRequest.headers.get('X-CSRF-Token')).toBe('new-csrf-token');
                    expect(retryRequest.withCredentials).toBe(true);
                    expect(retryRequest.headers.has('X-CSRF-Retry')).toBe(false);
                    expect(retryRequest.context.get(CSRF_ALREADY_RETRIED)).toBe(true);
                    done();
                },
            });
        });

        it('should NOT retry if request is already marked as retried in context (prevent infinite loops)', done => {
            const request = new HttpRequest(
                'POST',
                'http://test-api/api/resource',
                {},
                {
                    context: new HttpContext().set(CSRF_ALREADY_RETRIED, true),
                },
            );

            const handler = createErrorHandler(403, {
                errorCode: 'CSRF_VALIDATION_FAILED',
            });

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    // Should NOT retry - error should be propagated
                    expect(error.status).toBe(403);
                    expect(csrfService.refreshCsrfToken).not.toHaveBeenCalled();
                    expect(handler.handle).toHaveBeenCalledTimes(1);
                    done();
                },
            });
        });

        it('should not retry on 403 without CSRF_VALIDATION_FAILED errorCode', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});
            const handler = createErrorHandler(403, {
                errorCode: 'ACCESS_DENIED',
            });

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(403);
                    expect(csrfService.refreshCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should not retry CSRF failure for GET requests', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/resource');
            const handler = createErrorHandler(403, {
                errorCode: 'CSRF_VALIDATION_FAILED',
            });

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(403);
                    expect(csrfService.refreshCsrfToken).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should return original error if token refresh fails', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});
            const originalError = new HttpErrorResponse({
                status: 403,
                error: { errorCode: 'CSRF_VALIDATION_FAILED' },
            });
            const handler = {
                handle: jest.fn().mockReturnValue(throwError(() => originalError)),
            };
            csrfService.refreshCsrfToken.mockReturnValue(throwError(() => new Error('Refresh failed')));

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(403);
                    expect(readApiErrorBody(error)?.errorCode).toBe('CSRF_VALIDATION_FAILED');
                    done();
                },
            });
        });
    });

    describe('Concurrent CSRF failures - shared token refresh', () => {
        it('should share token refresh for concurrent CSRF failures', done => {
            const tokenSubject = new Subject<string>();
            csrfService.refreshCsrfToken.mockReturnValue(tokenSubject.asObservable().pipe(take(1)));

            const request1 = new HttpRequest('POST', 'http://test-api/api/resource1', {});
            const request2 = new HttpRequest('POST', 'http://test-api/api/resource2', {});

            let handler1CallCount = 0;
            let handler2CallCount = 0;

            const handler1: HttpHandler = {
                handle: jest.fn().mockImplementation(() => {
                    handler1CallCount++;
                    if (handler1CallCount === 1) {
                        return throwError(
                            () =>
                                new HttpErrorResponse({
                                    status: 403,
                                    error: {
                                        errorCode: 'CSRF_VALIDATION_FAILED',
                                    },
                                }),
                        );
                    }
                    return of(new HttpResponse({ body: { id: 1 } }));
                }),
            };

            const handler2: HttpHandler = {
                handle: jest.fn().mockImplementation(() => {
                    handler2CallCount++;
                    if (handler2CallCount === 1) {
                        return throwError(
                            () =>
                                new HttpErrorResponse({
                                    status: 403,
                                    error: {
                                        errorCode: 'CSRF_VALIDATION_FAILED',
                                    },
                                }),
                        );
                    }
                    return of(new HttpResponse({ body: { id: 2 } }));
                }),
            };

            let completedCount = 0;
            const checkComplete = () => {
                completedCount++;
                if (completedCount === 2) {
                    // refreshCsrfToken should only be called once
                    expect(csrfService.refreshCsrfToken).toHaveBeenCalledTimes(1);

                    // Both retry requests should have the same new token
                    const retry1 = (handler1.handle as jest.Mock<unknown, [HttpRequest<unknown>]>).mock.calls[1][0];
                    const retry2 = (handler2.handle as jest.Mock<unknown, [HttpRequest<unknown>]>).mock.calls[1][0];
                    expect(retry1.headers.get('X-CSRF-Token')).toBe('shared-new-token');
                    expect(retry2.headers.get('X-CSRF-Token')).toBe('shared-new-token');
                    done();
                }
            };

            // Start both requests
            spectator.service.intercept(request1, handler1).subscribe({ next: checkComplete });
            spectator.service.intercept(request2, handler2).subscribe({ next: checkComplete });

            // Emit the new token for both waiting requests
            tokenSubject.next('shared-new-token');
            tokenSubject.complete();
        });
    });

    describe('Other HTTP errors', () => {
        it('should propagate 401 errors', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/resource');
            const handler = createErrorHandler(401, {
                message: 'Unauthorized',
            });

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(401);
                    done();
                },
            });
        });

        it('should propagate 500 errors', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/resource', {});
            const handler = createErrorHandler(500, {
                message: 'Server error',
            });

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(500);
                    done();
                },
            });
        });

        it('should propagate network errors (status 0)', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/resource');
            const handler = createErrorHandler(0);

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(0);
                    done();
                },
            });
        });
    });

    describe('401 Unauthorized handling', () => {
        beforeEach(() => {
            authService.handleUnauthorized = jest.fn();
        });

        it('should call handleUnauthorized on 401 from protected endpoint', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/articles');
            const handler = createErrorHandler(401);

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(401);
                    expect(authService.handleUnauthorized).toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should NOT call handleUnauthorized on 401 from /api/auth/login', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/auth/login', {
                username: 'test',
                password: 'test',
            });
            const handler = createErrorHandler(401);

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(401);
                    expect(authService.handleUnauthorized).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should NOT call handleUnauthorized on 401 from /api/auth/me', done => {
            const request = new HttpRequest('GET', 'http://test-api/api/auth/me');
            const handler = createErrorHandler(401);

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(401);
                    expect(authService.handleUnauthorized).not.toHaveBeenCalled();
                    done();
                },
            });
        });

        it('should NOT call handleUnauthorized on 401 from /api/auth/logout', done => {
            const request = new HttpRequest('POST', 'http://test-api/api/auth/logout', {});
            const handler = createErrorHandler(401);

            spectator.service.intercept(request, handler).subscribe({
                error: (error: HttpErrorResponse) => {
                    expect(error.status).toBe(401);
                    expect(authService.handleUnauthorized).not.toHaveBeenCalled();
                    done();
                },
            });
        });
    });

    describe('Request that gets no answer', () => {
        const AUTH_CHECK_URL = 'http://test-api/api/auth/me';
        const CSRF_URL = 'http://test-api/api/auth/csrf';
        const noAnswer = new HttpErrorResponse({ status: 0 });
        const answer = new HttpResponse({ body: { success: true } });

        let attempts: number;
        let onNext: jest.Mock;
        let onError: jest.Mock;

        /** Fails with each of the errors in turn, then answers. */
        function send(url: string, errors: readonly HttpErrorResponse[]): void {
            const handler = {
                handle: () =>
                    defer(() => {
                        const error = errors[attempts];
                        attempts++;
                        return error ? throwError(() => error) : of(answer);
                    }),
            };
            spectator.service
                .intercept(new HttpRequest('GET', url), handler)
                .subscribe({ next: onNext, error: onError });
            jest.runAllTimers();
        }

        beforeEach(() => {
            jest.useFakeTimers();
            attempts = 0;
            onNext = jest.fn();
            onError = jest.fn();
        });

        afterEach(() => jest.useRealTimers());

        it.each([
            ['session check', AUTH_CHECK_URL],
            ['CSRF token', CSRF_URL],
        ])('should be asked again when it is for the %s', (_name, url) => {
            send(url, [noAnswer, noAnswer, noAnswer]);

            expect(onNext).toHaveBeenCalledWith(answer);
            expect(onError).not.toHaveBeenCalled();
        });

        it('should fail once three more attempts got no answer either', () => {
            send(AUTH_CHECK_URL, [noAnswer, noAnswer, noAnswer, noAnswer]);

            expect(attempts).toBe(4);
            expect(onError).toHaveBeenCalledWith(noAnswer);
        });

        it.each([401, 500])('should not repeat a session check the server did answer, with %s', status => {
            send(AUTH_CHECK_URL, [new HttpErrorResponse({ status })]);

            expect(attempts).toBe(1);
            expect(onError).toHaveBeenCalled();
        });

        it('should leave every other request to its caller', () => {
            send('http://test-api/api/articles/history', [noAnswer]);

            expect(attempts).toBe(1);
            expect(onError).toHaveBeenCalledWith(noAnswer);
        });
    });

    describe('authInterceptorProvider', () => {
        it('should provide correct configuration', () => {
            expect(authInterceptorProvider.provide.toString()).toContain('HTTP_INTERCEPTORS');
            expect(authInterceptorProvider.useClass).toBe(AuthInterceptor);
            expect(authInterceptorProvider.multi).toBe(true);
        });
    });
});
