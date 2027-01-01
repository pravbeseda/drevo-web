import { CountsApiService } from './counts-api.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { HistoryCountsDto } from '@drevo-web/shared';

describe('CountsApiService', () => {
    let spectator: SpectatorService<CountsApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: CountsApiService,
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

    it('should call GET /api/v2/moderation-counts and return the counts', () => {
        const mockCounts: HistoryCountsDto = { articles: 3, news: 1, pictures: 0 };

        spectator.service.getHistoryCounts().subscribe(result => {
            expect(result).toEqual(mockCounts);
        });

        const req = httpController.expectOne('/api/v2/moderation-counts');
        expect(req.request.method).toBe('GET');
        expect(req.request.withCredentials).toBe(true);
        req.flush(mockCounts);
    });

    it('should keep a failure of the background request away from the error toast', () => {
        spectator.service.getHistoryCounts().subscribe({ error: () => undefined });

        const req = httpController.expectOne('/api/v2/moderation-counts');
        expect(req.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
        req.flush({ type: 'about:blank', status: 500 }, { status: 500, statusText: 'Server Error' });
    });
});
