import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { LinksApiService } from './links-api.service';
import { LinksService, MAX_LINKS } from './links.service';

describe('LinksService', () => {
    let spectator: SpectatorService<LinksService>;
    let linksApiService: jest.Mocked<LinksApiService>;

    const createService = createServiceFactory({
        service: LinksService,
        mocks: [LinksApiService],
    });

    beforeEach(() => {
        spectator = createService();
        linksApiService = spectator.inject(LinksApiService);
    });

    it('should be created', () => {
        expect(spectator.service).toBeTruthy();
    });

    describe('getLinkStatuses', () => {
        it('should return empty object for empty links array', () => {
            let result: Record<string, boolean> | undefined;
            spectator.service.getLinkStatuses([]).subscribe(r => {
                result = r;
            });

            expect(result).toEqual({});
            expect(linksApiService.checkLinks).not.toHaveBeenCalled();
        });

        it('should give every link a status: the API names only those that lead nowhere', () => {
            linksApiService.checkLinks.mockReturnValue(of(['link2']));

            let result: Record<string, boolean> | undefined;
            spectator.service.getLinkStatuses(['link1', 'link2']).subscribe(r => {
                result = r;
            });

            expect(linksApiService.checkLinks).toHaveBeenCalledWith(['link1', 'link2']);
            expect(result).toEqual({ link1: true, link2: false });
        });

        it('should call checkLinks once when links count does not exceed MAX_LINKS', () => {
            const links = Array.from({ length: MAX_LINKS }, (_, i) => `link${i}`);
            linksApiService.checkLinks.mockReturnValue(of([]));

            spectator.service.getLinkStatuses(links).subscribe();

            expect(linksApiService.checkLinks).toHaveBeenCalledTimes(1);
            expect(linksApiService.checkLinks).toHaveBeenCalledWith(links);
        });

        it('should split links into batches of MAX_LINKS when array exceeds limit', () => {
            const links = Array.from({ length: MAX_LINKS + 1 }, (_, i) => `link${i}`);
            linksApiService.checkLinks.mockReturnValue(of([]));

            spectator.service.getLinkStatuses(links).subscribe();

            expect(linksApiService.checkLinks).toHaveBeenCalledTimes(2);
            expect(linksApiService.checkLinks).toHaveBeenNthCalledWith(1, links.slice(0, MAX_LINKS));
            expect(linksApiService.checkLinks).toHaveBeenNthCalledWith(2, links.slice(MAX_LINKS));
        });

        it('should merge results from all batches', () => {
            const links = Array.from({ length: MAX_LINKS + 1 }, (_, i) => `link${i}`);
            const [first] = links;
            const last = links[MAX_LINKS];

            linksApiService.checkLinks.mockReturnValueOnce(of([first])).mockReturnValueOnce(of([last]));

            let result: Record<string, boolean> | undefined;
            spectator.service.getLinkStatuses(links).subscribe(r => {
                result = r;
            });

            expect(Object.keys(result ?? {})).toHaveLength(links.length);
            expect(links.filter(link => !result?.[link])).toEqual([first, last]);
        });
    });
});
