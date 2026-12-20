import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { expectAny, expectObjectLike } from '@drevo-web/shared/testing';
import { createServiceFactory } from '@ngneat/spectator/jest';
import { LogDispatcher, LOG_PRODUCTION_MODE } from '../log-dispatcher.service';
import { LogEntry, LogLevel } from '../log-provider.interface';
import { SentryLogProvider } from './sentry-log.provider';

// Mock Sentry module
jest.mock('@sentry/angular', () => ({
    captureMessage: jest.fn(),
    captureException: jest.fn(),
    addBreadcrumb: jest.fn(),
}));

// Import mocked Sentry after mock is set up
import * as Sentry from '@sentry/angular';

const mockSentry = Sentry as jest.Mocked<typeof Sentry>;

describe('SentryLogProvider', () => {
    let provider: SentryLogProvider;

    const createEntry = (level: LogLevel, message = 'Test message', options: Partial<LogEntry> = {}): LogEntry => ({
        level,
        message,
        timestamp: new Date('2026-01-18T12:00:00Z'),
        ...options,
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('isAvailable', () => {
        it('should be available in production browser environment', () => {
            provider = new SentryLogProvider(true, true);
            expect(provider.isAvailable).toBe(true);
        });

        it('should not be available in development mode', () => {
            provider = new SentryLogProvider(false, true);
            expect(provider.isAvailable).toBe(false);
        });

        it('should not be available in SSR environment', () => {
            provider = new SentryLogProvider(true, false);
            expect(provider.isAvailable).toBe(false);
        });

        it('should not be available in development SSR', () => {
            provider = new SentryLogProvider(false, false);
            expect(provider.isAvailable).toBe(false);
        });
    });

    describe('log method with default options', () => {
        beforeEach(() => {
            provider = new SentryLogProvider(true, true);
        });

        it('should capture error level as captureMessage', () => {
            const entry = createEntry('error', 'Error occurred', {
                context: 'TestService',
                data: { userId: 123 },
            });

            provider.log(entry);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Error occurred',
                expect.objectContaining({
                    level: 'error',
                    tags: { 'log.context': 'TestService' },
                    extra: { data: { userId: 123 } },
                }),
            );
        });

        it('should capture the logged Error as exception', () => {
            const error = new Error('Something went wrong');
            const entry = createEntry('error', 'Error occurred', {
                context: 'TestService',
                data: { name: error.name, message: error.message, stack: error.stack },
                error,
                url: '/test-page',
            });

            provider.log(entry);

            expect(mockSentry.captureException).toHaveBeenCalledWith(
                error,
                expect.objectContaining({
                    tags: { 'log.context': 'TestService' },
                    extra: { message: 'Error occurred', url: '/test-page' },
                }),
            );
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
        });

        it('should capture warn level as captureMessage with warning severity', () => {
            const entry = createEntry('warn', 'Warning message');

            provider.log(entry);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Warning message',
                expect.objectContaining({
                    level: 'warning',
                }),
            );
        });

        it('should add breadcrumb for info level by default', () => {
            const entry = createEntry('info', 'Info message', {
                context: 'InfoContext',
                data: { key: 'value' },
            });

            provider.log(entry);

            expect(mockSentry.addBreadcrumb).toHaveBeenCalledWith({
                category: 'InfoContext',
                message: 'Info message',
                level: 'info',
                data: { key: 'value' },
                timestamp: expectAny(Number),
            });
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
        });

        it('should add breadcrumb for debug level by default', () => {
            const entry = createEntry('debug', 'Debug message');

            provider.log(entry);

            expect(mockSentry.addBreadcrumb).toHaveBeenCalledWith(
                expect.objectContaining({
                    category: 'app',
                    message: 'Debug message',
                    level: 'debug',
                }),
            );
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
        });

        it('should not send anything when unavailable', () => {
            provider = new SentryLogProvider(false, true);
            const entry = createEntry('error', 'Error message');

            provider.log(entry);

            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
            expect(mockSentry.captureException).not.toHaveBeenCalled();
            expect(mockSentry.addBreadcrumb).not.toHaveBeenCalled();
        });
    });

    describe('log method with an entry already reported to Sentry', () => {
        it('should send nothing, so the error is not captured twice', () => {
            provider = new SentryLogProvider(true, true);

            provider.log(createEntry('error', 'Unhandled error', { data: new Error('boom'), alreadyReported: true }));

            expect(mockSentry.captureException).not.toHaveBeenCalled();
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
            expect(mockSentry.addBreadcrumb).not.toHaveBeenCalled();
        });
    });

    describe('log method with custom minLevel', () => {
        it('should send info level when minLevel is info', () => {
            provider = new SentryLogProvider(true, true, { minLevel: 'info' });
            const entry = createEntry('info', 'Info message');

            provider.log(entry);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Info message',
                expect.objectContaining({ level: 'info' }),
            );
        });

        it('should add breadcrumb for debug when minLevel is info', () => {
            provider = new SentryLogProvider(true, true, { minLevel: 'info' });
            const entry = createEntry('debug', 'Debug message');

            provider.log(entry);

            expect(mockSentry.addBreadcrumb).toHaveBeenCalled();
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
        });

        it('should only send errors when minLevel is error', () => {
            provider = new SentryLogProvider(true, true, { minLevel: 'error' });

            provider.log(createEntry('warn', 'Warning'));
            provider.log(createEntry('info', 'Info'));
            provider.log(createEntry('debug', 'Debug'));

            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
            expect(mockSentry.addBreadcrumb).toHaveBeenCalledTimes(3);

            provider.log(createEntry('error', 'Error'));
            expect(mockSentry.captureMessage).toHaveBeenCalledTimes(1);
        });
    });

    describe('log method with breadcrumbs disabled', () => {
        it('should not add breadcrumb when disabled', () => {
            provider = new SentryLogProvider(true, true, {
                addBreadcrumbs: false,
            });
            const entry = createEntry('info', 'Info message');

            provider.log(entry);

            expect(mockSentry.addBreadcrumb).not.toHaveBeenCalled();
        });
    });

    describe('tags and extra data', () => {
        beforeEach(() => {
            provider = new SentryLogProvider(true, true);
        });

        it('should include url in extra when provided', () => {
            const entry = createEntry('error', 'Error', {
                url: '/some/page',
            });

            provider.log(entry);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Error',
                expect.objectContaining({
                    extra: { pageUrl: '/some/page' },
                }),
            );
        });

        it('should use "app" as default category for breadcrumb without context', () => {
            const entry = createEntry('info', 'Info message');

            provider.log(entry);

            expect(mockSentry.addBreadcrumb).toHaveBeenCalledWith(
                expect.objectContaining({
                    category: 'app',
                }),
            );
        });

        it('should not include empty tags when no context', () => {
            const entry = createEntry('error', 'Error');

            provider.log(entry);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Error',
                expect.objectContaining({
                    tags: {},
                }),
            );
        });
    });

    describe('behind the dispatcher', () => {
        const createDispatcher = createServiceFactory({
            service: LogDispatcher,
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: LOG_PRODUCTION_MODE, useValue: true },
            ],
        });

        it('should capture an Error logged through the dispatcher as exception (#474)', () => {
            const dispatcher = createDispatcher().service;
            dispatcher.registerProvider(new SentryLogProvider(true, true));
            const error = new Error('boom');

            dispatcher.dispatch('error', 'Failed', 'Ctx', error);

            expect(mockSentry.captureException).toHaveBeenCalledWith(error, expectAny(Object));
            expect(mockSentry.captureMessage).not.toHaveBeenCalled();
        });
    });

    describe('a request that got no answer', () => {
        const createDispatcher = createServiceFactory({
            service: LogDispatcher,
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: LOG_PRODUCTION_MODE, useValue: true },
            ],
        });
        const url = 'https://drevo-info.ru/api/counts';
        const noAnswer = new HttpErrorResponse({ status: 0, url });

        let dispatcher: LogDispatcher;

        beforeEach(() => {
            jest.spyOn(console, 'error').mockImplementation();
            jest.spyOn(console, 'warn').mockImplementation();
            dispatcher = createDispatcher().service;
            dispatcher.registerProvider(new SentryLogProvider(true, true));
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it('should go to one group as a warning, whatever was being loaded', () => {
            dispatcher.dispatch('error', 'Failed to load the counts', 'CountsService', noAnswer);

            expect(mockSentry.captureMessage).toHaveBeenCalledTimes(1);
            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Network error: Failed to load the counts',
                expect.objectContaining({
                    level: 'warning',
                    fingerprint: ['network-error'],
                    tags: { 'log.context': 'CountsService' },
                    extra: expectObjectLike({ data: expectObjectLike({ status: 0, url }) }),
                }),
            );
        });

        it('should differ from the failure before it, or the SDK drops it as a duplicate', () => {
            dispatcher.dispatch('warn', 'Auth check failed', 'AuthService', noAnswer);
            dispatcher.dispatch('error', 'Failed to fetch CSRF token', 'CsrfService', noAnswer);

            const [first, second] = mockSentry.captureMessage.mock.calls.map(([message]) => message);
            expect(second).not.toBe(first);
        });

        it.each([
            ['a warning', 'warn' as const, { error: noAnswer }],
            ['an error logged next to other details', 'error' as const, { articleId: 1, error: noAnswer }],
        ])('should recognise the response inside the data of %s', (_case, level, data) => {
            dispatcher.dispatch(level, 'Failed', 'Ctx', data);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Network error: Failed',
                expect.objectContaining({ fingerprint: ['network-error'] }),
            );
        });

        it.each([
            ['a response the server did send', new HttpErrorResponse({ status: 500, url })],
            ['details that merely have a zero status', { status: 0 }],
        ])('should keep %s in its own group', (_case, data) => {
            dispatcher.dispatch('error', 'Failed', 'Ctx', data);

            expect(mockSentry.captureMessage).toHaveBeenCalledWith(
                'Failed',
                expect.not.objectContaining({ fingerprint: expectAny(Array) }),
            );
        });
    });

    describe('provider properties', () => {
        it('should have name "sentry"', () => {
            provider = new SentryLogProvider(true, true);
            expect(provider.name).toBe('sentry');
        });
    });
});
