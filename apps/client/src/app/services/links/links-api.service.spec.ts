import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { LinksApiService } from './links-api.service';

const CHECK_URL = '/api/v2/wiki/link-check';

describe('LinksApiService', () => {
    let spectator: SpectatorService<LinksApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: LinksApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => {
        httpController.verify();
    });

    it('should be created', () => {
        expect(spectator.service).toBeTruthy();
    });

    describe('checkLinks', () => {
        it('should send the links as the targets to check', () => {
            spectator.service.checkLinks(['link1', 'link2']).subscribe();

            const req = httpController.expectOne(CHECK_URL);
            expect(req.request.method).toBe('POST');
            expect(req.request.withCredentials).toBe(true);
            expect(req.request.body).toEqual({ targets: ['link1', 'link2'] });
            req.flush({ missing: [] });
        });

        it('should return the links that lead nowhere', () => {
            let result: readonly string[] | undefined;
            spectator.service.checkLinks(['link1', 'link2']).subscribe(missing => (result = missing));

            httpController.expectOne(CHECK_URL).flush({ missing: ['link2'] });

            expect(result).toEqual(['link2']);
        });
    });
});
