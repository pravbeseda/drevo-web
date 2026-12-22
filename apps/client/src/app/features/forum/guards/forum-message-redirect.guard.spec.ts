import { forumMessageMatcher, forumMessageRedirectGuard } from './forum-message-redirect.guard';
import { ForumService } from '../../../services/forum/forum.service';
import { createRouteSnapshot } from '../../../shared/testing/route-testing.helper';
import { HttpErrorResponse } from '@angular/common/http';
import { EnvironmentInjector, Injectable, runInInjectionContext } from '@angular/core';
import {
    ActivatedRouteSnapshot,
    Router,
    RouterStateSnapshot,
    UrlSegment,
    UrlSegmentGroup,
    UrlTree,
    provideRouter,
} from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { MockLogger, MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { Observable, firstValueFrom, isObservable, of, throwError } from 'rxjs';

@Injectable()
class GuardTestHelper {}

describe('forumMessageMatcher', () => {
    const match = (...paths: string[]) =>
        forumMessageMatcher(
            paths.map(path => new UrlSegment(path, {})),
            new UrlSegmentGroup([], {}),
            {},
        );

    it('takes a single message id and names it messageId', () => {
        const result = match('123');

        expect(result?.consumed.map(segment => segment.path)).toEqual(['123']);
        expect(result?.posParams?.['messageId'].path).toBe('123');
    });

    it.each([
        ['a section', ['common']],
        ['zero', ['0']],
        ['a leading zero', ['0123']],
        ['a number with a tail', ['12abc']],
        ['two segments', ['123', '45']],
        ['no segment', []],
    ])('leaves %s to the routes after it', (_case, paths) => {
        expect(match(...paths)).toBeNull();
    });

    it('takes an id carrying matrix params too, leaving them to the guard', () => {
        const result = forumMessageMatcher([new UrlSegment('123', { id: '7' })], new UrlSegmentGroup([], {}), {});

        expect(result?.posParams?.['messageId'].path).toBe('123');
    });
});

describe('forumMessageRedirectGuard', () => {
    let spectator: SpectatorService<GuardTestHelper>;
    let forumService: { getMessageTopic: jest.Mock };
    let logger: MockLogger;

    const createService = createServiceFactory({
        service: GuardTestHelper,
        providers: [provideRouter([]), mockLoggerProvider(), { provide: ForumService, useFactory: () => forumService }],
    });

    beforeEach(() => {
        forumService = { getMessageTopic: jest.fn().mockReturnValue(of(42)) };
        spectator = createService();
        logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;
    });

    const resultOf = async (route: ActivatedRouteSnapshot): Promise<unknown> => {
        const result = runInInjectionContext(spectator.inject(EnvironmentInjector), () =>
            forumMessageRedirectGuard(route, {} as RouterStateSnapshot),
        );
        return isObservable(result) ? firstValueFrom(result as Observable<unknown>) : result;
    };

    const redirectOf = async (route: ActivatedRouteSnapshot): Promise<string> => {
        const value = await resultOf(route);
        expect(value).toBeInstanceOf(UrlTree);
        return spectator.inject(Router).serializeUrl(value as UrlTree);
    };

    it('opens the topic of the message, anchored on it', async () => {
        expect(await redirectOf(createRouteSnapshot({ messageId: '99' }))).toBe('/forum/topic/42/99');
        expect(forumService.getMessageTopic).toHaveBeenCalledWith(99);
    });

    it('sends an address whose id it cannot read to the forum, asking nothing', async () => {
        const route = createRouteSnapshot({ messageId: '99' }, [new UrlSegment('99', { id: '7' })]);

        expect(await redirectOf(route)).toBe('/forum');
        expect(forumService.getMessageTopic).not.toHaveBeenCalled();
    });

    it('lets the route report a message the forum does not know, naming no topic', async () => {
        forumService.getMessageTopic.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

        expect(await resultOf(createRouteSnapshot({ messageId: '99' }))).toBe(true);
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('logs a failed lookup and sends the reader to the forum', async () => {
        const error = new HttpErrorResponse({ status: 500 });
        forumService.getMessageTopic.mockReturnValue(throwError(() => error));

        expect(await redirectOf(createRouteSnapshot({ messageId: '99' }))).toBe('/forum');
        expect(logger.error).toHaveBeenCalledWith('Failed to resolve the forum message 99', error);
    });
});
