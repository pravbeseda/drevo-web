import { resolveUserProfile, UserProfileResolveResult } from './user-profile.resolver';
import { UserProfileService } from '../../../services/users/user-profile.service';
import { createRouteSnapshot } from '../../../shared/testing/route-testing.helper';
import { HttpErrorResponse } from '@angular/common/http';
import { UrlSegment } from '@angular/router';
import { Logger, SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import { UserProfile } from '@drevo-web/shared';
import { of, throwError } from 'rxjs';

const profile: UserProfile = {
    id: 501,
    login: 'nikolaya',
    name: 'Николай А.',
    totals: { articleEdits: 0, articleEditsPending: 0, newsEdits: 0, newsEditsPending: 0, forumMessages: 0 },
    activity: [],
};

describe('resolveUserProfile', () => {
    let service: jest.Mocked<Pick<UserProfileService, 'getByLogin'>>;
    let logger: jest.Mocked<Pick<Logger, 'error'>>;

    beforeEach(() => {
        service = { getByLogin: jest.fn() };
        logger = { error: jest.fn() };
    });

    function resolve(params: Record<string, string>, segments?: UrlSegment[]): UserProfileResolveResult | undefined {
        let result: UserProfileResolveResult | undefined;
        resolveUserProfile(
            service as unknown as UserProfileService,
            logger as unknown as Logger,
            createRouteSnapshot(params, segments),
        ).subscribe(value => (result = value));
        return result;
    }

    it('should load the profile by the login and title the page with the name', () => {
        service.getByLogin.mockReturnValue(of(profile));

        expect(resolve({ login: 'nikolaya' })).toEqual({ title: 'Николай А.', profile });
        expect(service.getByLogin).toHaveBeenCalledWith('nikolaya', expect.anything());
    });

    it('should keep a 404 away from the error toast, the page answers it itself', () => {
        service.getByLogin.mockReturnValue(of(profile));

        resolve({ login: 'nikolaya' });

        const context = service.getByLogin.mock.calls[0][1];
        expect(context?.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
    });

    it('should answer not-found for a user the API does not know, without logging it', () => {
        service.getByLogin.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

        expect(resolve({ login: 'nobody' })).toBe('not-found');
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('should answer load-error and log the cause of any other failure', () => {
        const failure = new HttpErrorResponse({ status: 500 });
        service.getByLogin.mockReturnValue(throwError(() => failure));

        expect(resolve({ login: 'nikolaya' })).toBe('load-error');
        expect(logger.error).toHaveBeenCalledWith('Failed to load the profile of nikolaya', failure);
    });

    it('should answer not-found for an address with matrix params, without asking the API', () => {
        expect(resolve({ login: 'nikolaya' }, [new UrlSegment('nikolaya', { login: 'admin' })])).toBe('not-found');
        expect(service.getByLogin).not.toHaveBeenCalled();
    });
});
