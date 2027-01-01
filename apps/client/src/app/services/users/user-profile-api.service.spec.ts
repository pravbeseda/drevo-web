import { UserProfileApiService } from './user-profile-api.service';
import { HttpContext, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import { UserProfileDto } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';

describe('UserProfileApiService', () => {
    let spectator: SpectatorService<UserProfileApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: UserProfileApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    const dto: UserProfileDto = {
        id: 501,
        login: 'nikolaya',
        name: 'Николай А.',
        role: 'moder',
        registeredAt: '2009-03-14T10:00:00+03:00',
        country: 'Москва, Россия',
        faith: 'православие',
        about: null,
        totals: {
            articleEdits: 1284,
            articleEditsPending: 12,
            newsEdits: 37,
            newsEditsPending: 0,
            forumMessages: 912,
            reviews: null,
        },
        activity: [],
    };

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => httpController.verify());

    describe('getProfile', () => {
        it('should GET /api/v2/users/{login} with credentials and return the body as is', () => {
            let result: UserProfileDto | undefined;
            spectator.service.getProfile('nikolaya').subscribe(body => (result = body));

            const req = httpController.expectOne('/api/v2/users/nikolaya');
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(dto);

            expect(result).toEqual(dto);
        });

        it('should encode the login as one path segment', () => {
            spectator.service.getProfile('a/b c').subscribe();

            httpController.expectOne('/api/v2/users/a%2Fb%20c').flush(dto);
        });

        it('should pass the caller context on', () => {
            const context = new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]);
            spectator.service.getProfile('nikolaya', context).subscribe();

            const req = httpController.expectOne('/api/v2/users/nikolaya');
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush(dto);
        });
    });

    describe('getProfileByName', () => {
        it('should GET /api/v2/users/by-name/{name}, the name encoded as the contract asks', () => {
            let result: UserProfileDto | undefined;
            spectator.service.getProfileByName('Николай А. (м/н)+').subscribe(body => (result = body));

            const req = httpController.expectOne(`/api/v2/users/by-name/${encodeURIComponent('Николай А. (м/н)+')}`);
            expect(req.request.method).toBe('GET');
            expect(req.request.withCredentials).toBe(true);
            req.flush(dto);

            expect(result).toEqual(dto);
        });

        it('should pass the caller context on', () => {
            const context = new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [404]);
            spectator.service.getProfileByName('Николай А.', context).subscribe();

            const req = httpController.expectOne(`/api/v2/users/by-name/${encodeURIComponent('Николай А.')}`);
            expect(req.request.context.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
            req.flush(dto);
        });
    });
});
