import { RemarkApiService } from './remark-api.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { RemarkListDto } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, Observable } from 'rxjs';

jest.mock('../../../environments/environment', () => ({
    environment: { apiUrl: 'http://test-api' },
}));

describe('RemarkApiService', () => {
    let spectator: SpectatorService<RemarkApiService>;
    let httpController: HttpTestingController;

    const createService = createServiceFactory({
        service: RemarkApiService,
        providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    const list: RemarkListDto = {
        edit: { page: { id: 5, title: 'Статья' }, author: null, isOpen: true, lastVersionId: 7 },
        canAdd: true,
        remarks: [],
    };

    beforeEach(() => {
        spectator = createService();
        httpController = spectator.inject(HttpTestingController);
    });

    afterEach(() => httpController.verify());

    async function answer(
        request$: Observable<RemarkListDto>,
        method: string,
        url: string,
    ): Promise<TestRequest['request']> {
        const answered = firstValueFrom(request$);
        const sent = httpController.expectOne({ method, url: `http://test-api${url}` });
        sent.flush(list);
        expect(await answered).toEqual(list);
        expect(sent.request.withCredentials).toBe(true);
        expect(sent.request.context.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
        return sent.request;
    }

    it.each([
        ['articles', '/api/v2/article-versions/7/remarks'],
        ['news', '/api/v2/news-versions/7/remarks'],
    ] as const)('should read the remarks of a version of %s', async (kind, url) => {
        await answer(spectator.service.getList(kind, 7), 'GET', url);
    });

    it.each([
        ['articles', '/api/v2/article-versions/7/remarks'],
        ['news', '/api/v2/news-versions/7/remarks'],
    ] as const)('should send a remark on a version of %s', async (kind, url) => {
        const remark = { text: 'Нужен источник' };

        const request = await answer(spectator.service.add(kind, 7, remark), 'POST', url);

        expect(request.body).toEqual(remark);
    });

    it('should delete a remark', async () => {
        await answer(spectator.service.delete(17), 'DELETE', '/api/v2/edit-remarks/17');
    });
});
