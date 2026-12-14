import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { createHttpFactory, HttpMethod, SpectatorHttp } from '@ngneat/spectator/jest';
import { Observable } from 'rxjs';
import { mockLoggerProvider } from '../testing';
import { LOGIN_UNAVAILABLE_PROBLEM, LoginUnavailableRetryInterceptor } from './login-unavailable-retry.interceptor';

@Injectable()
class TestHttpService {
    private readonly http = inject(HttpClient);

    get(url: string): Observable<unknown> {
        return this.http.get(url);
    }

    post(url: string, body: unknown): Observable<unknown> {
        return this.http.post(url, body);
    }
}

const loginUnavailable = { type: LOGIN_UNAVAILABLE_PROBLEM, title: 'Login unavailable', status: 503 };

describe('LoginUnavailableRetryInterceptor', () => {
    let spectator: SpectatorHttp<TestHttpService>;
    let onNext: jest.Mock;
    let onError: jest.Mock;

    const createHttp = createHttpFactory({
        service: TestHttpService,
        providers: [
            { provide: HTTP_INTERCEPTORS, useClass: LoginUnavailableRetryInterceptor, multi: true },
            mockLoggerProvider(),
        ],
    });

    beforeEach(() => {
        jest.useFakeTimers();
        spectator = createHttp();
        onNext = jest.fn();
        onError = jest.fn();
    });

    afterEach(() => jest.useRealTimers());

    function get(): void {
        spectator.service.get('/api/v2/users/nikolaya').subscribe({ next: onNext, error: onError });
    }

    function answerUnavailable(retryAfter?: string): void {
        spectator.expectOne('/api/v2/users/nikolaya', HttpMethod.GET).flush(loginUnavailable, {
            status: 503,
            statusText: 'Service Unavailable',
            headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter },
        });
    }

    it('should ask again once Retry-After has passed, and pass the answer on', () => {
        get();
        answerUnavailable('2');

        jest.advanceTimersByTime(1999);
        spectator.controller.expectNone('/api/v2/users/nikolaya');
        jest.advanceTimersByTime(1);
        spectator.expectOne('/api/v2/users/nikolaya', HttpMethod.GET).flush({ login: 'nikolaya' });

        expect(onNext).toHaveBeenCalledWith({ login: 'nikolaya' });
        expect(onError).not.toHaveBeenCalled();
    });

    it('should wait no longer than five seconds, whatever Retry-After asks', () => {
        get();
        answerUnavailable('60');

        jest.advanceTimersByTime(5000);

        spectator.expectOne('/api/v2/users/nikolaya', HttpMethod.GET).flush({});
        expect(onNext).toHaveBeenCalled();
    });

    it.each([
        ['missing', undefined],
        ['not a number of seconds', 'Wed, 21 Oct 2026 07:28:00 GMT'],
    ])('should wait the longest when Retry-After is %s', (_case, retryAfter) => {
        get();
        answerUnavailable(retryAfter);

        jest.advanceTimersByTime(4999);
        spectator.controller.expectNone('/api/v2/users/nikolaya');
        jest.advanceTimersByTime(1);

        spectator.expectOne('/api/v2/users/nikolaya', HttpMethod.GET).flush({});
    });

    it('should give up after one retry', () => {
        get();
        answerUnavailable('1');
        jest.advanceTimersByTime(1000);
        answerUnavailable('1');
        jest.advanceTimersByTime(1000);

        spectator.controller.expectNone('/api/v2/users/nikolaya');
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 503 }));
    });

    it('should retry a write too: the firewall refused it before anything ran', () => {
        spectator.service.post('/api/v2/forum/topics', { title: 'Тема' }).subscribe({ next: onNext });
        spectator.expectOne('/api/v2/forum/topics', HttpMethod.POST).flush(loginUnavailable, {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Retry-After': '1' },
        });

        jest.advanceTimersByTime(1000);

        spectator.expectOne('/api/v2/forum/topics', HttpMethod.POST).flush({ id: 1 });
        expect(onNext).toHaveBeenCalledWith({ id: 1 });
    });

    it.each([
        ['a 503 of another kind', { title: 'Service Unavailable' }, 503],
        ['a 503 with no body', '', 503],
        ['a server error', loginUnavailable, 500],
        ['a sign-out', { type: 'about:blank', status: 401 }, 401],
    ])('should pass %s straight through', (_case, body, status) => {
        get();
        spectator
            .expectOne('/api/v2/users/nikolaya', HttpMethod.GET)
            .flush(body, { status, statusText: 'Error', headers: { 'Retry-After': '1' } });

        jest.advanceTimersByTime(5000);

        spectator.controller.expectNone('/api/v2/users/nikolaya');
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status }));
    });
});
