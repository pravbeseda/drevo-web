import { PageTitleStrategy } from './page-title.strategy';
import { ArticleService } from './articles';
import { PictureService } from './pictures/picture.service';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { Picture } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { MockProvider } from 'ng-mocks';
import { Subject } from 'rxjs';

function makeRoute(data: Record<string, unknown> = {}): ActivatedRouteSnapshot {
    return { firstChild: null, data } as unknown as ActivatedRouteSnapshot;
}

function makeSnapshot(...routes: ActivatedRouteSnapshot[]): RouterStateSnapshot {
    if (routes.length === 0) {
        return { root: makeRoute() } as unknown as RouterStateSnapshot;
    }

    for (let i = 0; i < routes.length - 1; i++) {
        (routes[i] as { firstChild: ActivatedRouteSnapshot | null }).firstChild = routes[i + 1];
    }

    return { root: routes[0] } as unknown as RouterStateSnapshot;
}

describe('PageTitleStrategy', () => {
    let spectator: SpectatorService<PageTitleStrategy>;
    let renamedSubject: Subject<{ articleId: number; title: string }>;
    let changedPictureSubject: Subject<Picture>;
    const createService = createServiceFactory({
        service: PageTitleStrategy,
        providers: [
            mockLoggerProvider(),
            MockProvider(ArticleService, {
                get renamed$() {
                    return renamedSubject.asObservable();
                },
            }),
            MockProvider(PictureService, {
                get changed$() {
                    return changedPictureSubject.asObservable();
                },
            }),
        ],
        mocks: [Title],
    });

    beforeEach(() => {
        renamedSubject = new Subject();
        changedPictureSubject = new Subject();
        spectator = createService();
    });

    it('should be created', () => {
        expect(spectator.service).toBeTruthy();
    });

    it('should have default pageTitle "Древо"', () => {
        expect(spectator.service.pageTitle()).toBe('Древо');
    });

    describe('updateTitle with buildTitle', () => {
        it('should set pageTitle signal and document title with suffix when route has title', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Главная');

            spectator.service.updateTitle(makeSnapshot());

            expect(spectator.service.pageTitle()).toBe('Главная');
            expect(titleService.setTitle).toHaveBeenCalledWith('Главная - Древо');
        });

        it('should reset to default when route has no title', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            spectator.service.updateTitle(makeSnapshot());

            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(titleService.setTitle).toHaveBeenCalledWith('Древо');
        });

        it('should reset to default after navigating from titled route to untitled route', () => {
            const titleService = spectator.inject(Title);
            const buildTitleSpy = jest.spyOn(spectator.service, 'buildTitle');

            buildTitleSpy.mockReturnValue('Статья');
            spectator.service.updateTitle(makeSnapshot());
            expect(spectator.service.pageTitle()).toBe('Статья');

            buildTitleSpy.mockReturnValue(undefined);
            spectator.service.updateTitle(makeSnapshot());
            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(titleService.setTitle).toHaveBeenLastCalledWith('Древо');
        });
    });

    describe('titlePrefix', () => {
        it('should apply titlePrefix to document title but not to pageTitle', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Берёза');

            spectator.service.updateTitle(makeSnapshot(makeRoute({ titlePrefix: '#' })));

            expect(spectator.service.pageTitle()).toBe('Берёза');
            expect(titleService.setTitle).toHaveBeenCalledWith('# Берёза - Древо');
        });

        it('should ignore a titlePrefix that is not a string', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Берёза');

            spectator.service.updateTitle(makeSnapshot(makeRoute({ titlePrefix: 42 })));

            expect(titleService.setTitle).toHaveBeenCalledWith('Берёза - Древо');
        });

        it('should not apply titlePrefix when route has no title', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            spectator.service.updateTitle(makeSnapshot(makeRoute({ titlePrefix: '#' })));

            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(titleService.setTitle).toHaveBeenCalledWith('Древо');
        });
    });

    describe('pageSubtitle', () => {
        const subtitle = { prefix: 'к статье', label: 'Макарий Великий', link: '/articles/7' };
        let buildTitle: jest.SpyInstance;

        beforeEach(() => {
            buildTitle = jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);
        });

        it('should be undefined by default', () => {
            expect(spectator.service.pageSubtitle()).toBeUndefined();
        });

        it('should expose the subtitle the leaf route resolves', () => {
            buildTitle.mockReturnValue('Переименование');

            spectator.service.updateTitle(makeSnapshot(makeRoute(), makeRoute({ subtitle })));

            expect(spectator.service.pageSubtitle()).toEqual(subtitle);
            expect(spectator.service.pageTitle()).toBe('Переименование');
        });

        it('should not inherit the subtitle from a parent route', () => {
            spectator.service.updateTitle(makeSnapshot(makeRoute({ subtitle }), makeRoute()));

            expect(spectator.service.pageSubtitle()).toBeUndefined();
        });

        it('should ignore a subtitle of the wrong shape', () => {
            spectator.service.updateTitle(makeSnapshot(makeRoute({ subtitle: { label: 'Макарий Великий' } })));

            expect(spectator.service.pageSubtitle()).toBeUndefined();
        });

        it('should drop the subtitle when an article is the title context', () => {
            spectator.service.updateTitle(
                makeSnapshot(
                    makeRoute({ titleSource: 'article', article: { articleId: 7, title: 'Макарий Великий' } }),
                    makeRoute({ subtitle }),
                ),
            );

            expect(spectator.service.pageSubtitle()).toBeUndefined();
        });

        it('should clear the subtitle on the next navigation', () => {
            spectator.service.updateTitle(makeSnapshot(makeRoute({ subtitle })));
            spectator.service.updateTitle(makeSnapshot(makeRoute()));

            expect(spectator.service.pageSubtitle()).toBeUndefined();
        });
    });

    describe('titleSource', () => {
        it('should read title from resolved article data when titleSource is set', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Фотосинтез' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe('Фотосинтез');
            expect(titleService.setTitle).toHaveBeenCalledWith('Фотосинтез - Древо');
        });

        it('should compose tab title with article title when both are present', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('История версий');

            const parent = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Фотосинтез' },
            });
            const child = makeRoute();
            spectator.service.updateTitle(makeSnapshot(parent, child));

            expect(spectator.service.pageTitle()).toBe('История версий: Фотосинтез');
            expect(titleService.setTitle).toHaveBeenCalledWith('История версий: Фотосинтез - Древо');
        });

        it('should find titleSource on parent route when leaf has no titleSource', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const parent = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Берёза' },
            });
            const child = makeRoute();
            spectator.service.updateTitle(makeSnapshot(parent, child));

            expect(spectator.service.pageTitle()).toBe('Берёза');
        });

        it('should fall back to default when titleSource points to missing data', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({ titleSource: 'article' });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(titleService.setTitle).toHaveBeenCalledWith('Древо');
        });

        it('should warn when a route names a title source with no data behind it', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);
            const logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;

            spectator.service.updateTitle(makeSnapshot(makeRoute({ titleSource: 'article' })));

            expect(logger.warn).toHaveBeenCalled();
        });

        it.each(['not-found', 'load-error'])('should not warn when the page resolved to %s', failure => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);
            const logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;

            spectator.service.updateTitle(makeSnapshot(makeRoute({ titleSource: 'article', article: failure })));

            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(logger.warn).not.toHaveBeenCalled();
        });

        it('should fall back to default when titleSource points to a title that is not a string', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({ titleSource: 'version', version: { title: 42 } });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe('Древо');
            expect(titleService.setTitle).toHaveBeenCalledWith('Древо');
        });

        it('should apply titlePrefix together with titleSource', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'version',
                titlePrefix: '*',
                version: { title: 'Берёза' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe('Берёза');
            expect(titleService.setTitle).toHaveBeenCalledWith('* Берёза - Древо');
        });

        it('should truncate long title in document title but keep full title in pageTitle signal', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const longTitle = 'А'.repeat(60);
            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: longTitle },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe(longTitle);
            expect(titleService.setTitle).toHaveBeenCalledWith('А'.repeat(50) + '… - Древо');
        });

        it('should not truncate short title in document title', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Берёза' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.pageTitle()).toBe('Берёза');
            expect(titleService.setTitle).toHaveBeenCalledWith('Берёза - Древо');
        });

        it('should set titleContext when titleSource is article with articleId', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Фотосинтез' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 42, title: 'Фотосинтез' });
        });

        it('should reset titleContext when navigating to non-article page', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const articleRoute = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Фотосинтез' },
            });
            spectator.service.updateTitle(makeSnapshot(articleRoute));
            expect(spectator.service.titleContext()).toBeTruthy();

            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Главная');
            spectator.service.updateTitle(makeSnapshot(makeRoute()));
            expect(spectator.service.titleContext()).toBeUndefined();
        });

        it('should reset titleContext when titleSource is not article', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'version',
                version: { title: 'Берёза' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            expect(spectator.service.titleContext()).toBeUndefined();
        });

        it('should not inherit titlePrefix from parent route', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('История версий');

            const parent = makeRoute({
                titleSource: 'article',
                titlePrefix: '*',
                article: { articleId: 1, title: 'Берёза' },
            });
            const child = makeRoute();
            spectator.service.updateTitle(makeSnapshot(parent, child));

            expect(spectator.service.pageTitle()).toBe('История версий: Берёза');
            expect(titleService.setTitle).toHaveBeenCalledWith('История версий: Берёза - Древо');
        });

        it('should preserve renamed titleContext when navigating between tabs of same article', () => {
            const titleService = spectator.inject(Title);
            const buildTitleSpy = jest.spyOn(spectator.service, 'buildTitle');

            // Initial nav to article page (no tab title).
            buildTitleSpy.mockReturnValue(undefined);
            const initial = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Старое' },
            });
            spectator.service.updateTitle(makeSnapshot(initial));

            // Rename — context updates, route snapshot still has old title.
            renamedSubject.next({ articleId: 42, title: 'Новое' });
            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 42, title: 'Новое' });

            // Navigate to "Версии" tab — parent snapshot carries STALE article data.
            buildTitleSpy.mockReturnValue('История версий');
            const staleParent = makeRoute({
                titleSource: 'article',
                article: { articleId: 42, title: 'Старое' },
            });
            const tabChild = makeRoute();
            spectator.service.updateTitle(makeSnapshot(staleParent, tabChild));

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 42, title: 'Новое' });
            expect(spectator.service.pageTitle()).toBe('История версий: Новое');
            expect(titleService.setTitle).toHaveBeenLastCalledWith('История версий: Новое - Древо');
        });

        it('should refresh titleContext when navigating between different articles', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            spectator.service.updateTitle(
                makeSnapshot(
                    makeRoute({
                        titleSource: 'article',
                        article: { articleId: 1, title: 'Берёза' },
                    }),
                ),
            );

            spectator.service.updateTitle(
                makeSnapshot(
                    makeRoute({
                        titleSource: 'article',
                        article: { articleId: 2, title: 'Сосна' },
                    }),
                ),
            );

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 2, title: 'Сосна' });
        });

        it('should refresh titleContext between different missing articles (both id 0)', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            spectator.service.updateTitle(
                makeSnapshot(
                    makeRoute({
                        titleSource: 'article',
                        article: { articleId: 0, title: 'СВЯТОЙ АНДРЕЙ' },
                    }),
                ),
            );

            spectator.service.updateTitle(
                makeSnapshot(
                    makeRoute({
                        titleSource: 'article',
                        article: { articleId: 0, title: 'СВЯТОЙ ПЁТР' },
                    }),
                ),
            );

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 0, title: 'СВЯТОЙ ПЁТР' });
        });
    });

    describe('news title context', () => {
        it('should head a news page with the news item, composing its tab titles', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Версии');

            spectator.service.updateTitle(
                makeSnapshot(makeRoute({ titleSource: 'news', news: { articleId: 7, title: 'Новость' } })),
            );

            expect(spectator.service.titleContext()).toEqual({ kind: 'news', articleId: 7, title: 'Новость' });
            expect(spectator.service.pageTitle()).toBe('Версии: Новость');
        });

        it('should not retitle a news item when an article with the same id is renamed', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);
            spectator.service.updateTitle(
                makeSnapshot(makeRoute({ titleSource: 'news', news: { articleId: 7, title: 'Новость' } })),
            );

            renamedSubject.next({ articleId: 7, title: 'Статья' });

            expect(spectator.service.pageTitle()).toBe('Новость');
        });

        it('should refresh the context between an article and a news item with the same id', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);
            spectator.service.updateTitle(
                makeSnapshot(makeRoute({ titleSource: 'article', article: { articleId: 7, title: 'Статья' } })),
            );

            spectator.service.updateTitle(
                makeSnapshot(makeRoute({ titleSource: 'news', news: { articleId: 7, title: 'Новость' } })),
            );

            expect(spectator.service.titleContext()).toEqual({ kind: 'news', articleId: 7, title: 'Новость' });
        });
    });

    describe('rename event handling', () => {
        it('should update pageTitle and document title when rename event matches articleId', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Старое' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            renamedSubject.next({ articleId: 1, title: 'Новое' });

            expect(spectator.service.pageTitle()).toBe('Новое');
            expect(titleService.setTitle).toHaveBeenCalledWith('Новое - Древо');
        });

        it('should update titleContext with new title on rename event', () => {
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Старое' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            renamedSubject.next({ articleId: 1, title: 'Новое' });

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 1, title: 'Новое' });
        });

        it('should recompose pageTitle when rename arrives while on a tab', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('История версий');

            const parent = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Старое' },
            });
            const tabChild = makeRoute();
            spectator.service.updateTitle(makeSnapshot(parent, tabChild));
            expect(spectator.service.pageTitle()).toBe('История версий: Старое');

            renamedSubject.next({ articleId: 1, title: 'Новое' });

            expect(spectator.service.pageTitle()).toBe('История версий: Новое');
            expect(titleService.setTitle).toHaveBeenLastCalledWith('История версий: Новое - Древо');
        });

        it('should ignore rename event when no article context is active', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue('Главная');
            spectator.service.updateTitle(makeSnapshot());
            (titleService.setTitle as jest.Mock).mockClear();

            renamedSubject.next({ articleId: 1, title: 'Новое' });

            expect(spectator.service.pageTitle()).toBe('Главная');
            expect(titleService.setTitle).not.toHaveBeenCalled();
        });

        it('should ignore rename event for a different articleId', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Берёза' },
            });
            spectator.service.updateTitle(makeSnapshot(route));
            (titleService.setTitle as jest.Mock).mockClear();

            renamedSubject.next({ articleId: 99, title: 'Чужое' });

            expect(spectator.service.titleContext()).toEqual({ kind: 'articles', articleId: 1, title: 'Берёза' });
            expect(titleService.setTitle).not.toHaveBeenCalled();
        });

        it('should truncate long title in document title after rename', () => {
            const titleService = spectator.inject(Title);
            jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined);

            const route = makeRoute({
                titleSource: 'article',
                article: { articleId: 1, title: 'Short' },
            });
            spectator.service.updateTitle(makeSnapshot(route));

            const longTitle = 'Б'.repeat(60);
            renamedSubject.next({ articleId: 1, title: longTitle });

            expect(spectator.service.pageTitle()).toBe(longTitle);
            expect(titleService.setTitle).toHaveBeenCalledWith('Б'.repeat(50) + '… - Древо');
        });
    });

    describe('picture title', () => {
        const PICTURE = { id: 42, title: 'Старая подпись' } as Picture;

        beforeEach(() => jest.spyOn(spectator.service, 'buildTitle').mockReturnValue(undefined));

        function openPicture(picture: Picture | 'not-found'): void {
            spectator.service.updateTitle(
                makeSnapshot(makeRoute({ titleSource: 'picture', titlePrefix: '🖼️', picture })),
            );
        }

        it('should follow the caption of the picture that heads the page', () => {
            openPicture(PICTURE);

            changedPictureSubject.next({ ...PICTURE, title: 'Новая подпись' });

            expect(spectator.service.pageTitle()).toBe('Новая подпись');
            expect(spectator.inject(Title).setTitle).toHaveBeenLastCalledWith('🖼️ Новая подпись - Древо');
        });

        it('should keep the new caption when the reader stays on the picture', () => {
            openPicture(PICTURE);
            changedPictureSubject.next({ ...PICTURE, title: 'Новая подпись' });

            // Forward to the address of the lightbox: the route still holds what it resolved.
            openPicture(PICTURE);

            expect(spectator.service.pageTitle()).toBe('Новая подпись');
            expect(spectator.inject(Title).setTitle).toHaveBeenLastCalledWith('🖼️ Новая подпись - Древо');
        });

        it('should take the caption as loaded when the reader comes back to the picture', () => {
            openPicture(PICTURE);
            changedPictureSubject.next({ ...PICTURE, title: 'Новая подпись' });
            spectator.service.updateTitle(makeSnapshot());

            openPicture({ ...PICTURE, title: 'Ещё новее' });

            expect(spectator.service.pageTitle()).toBe('Ещё новее');
        });

        it('should take the caption of another picture', () => {
            openPicture(PICTURE);

            openPicture({ ...PICTURE, id: 43, title: 'Другая' });

            expect(spectator.service.pageTitle()).toBe('Другая');
        });

        it.each<readonly [string, () => void]>([
            ['another picture', () => openPicture({ ...PICTURE, id: 43, title: 'Заголовок страницы' })],
            [
                'an article with the same id',
                () =>
                    spectator.service.updateTitle(
                        makeSnapshot(
                            makeRoute({
                                titleSource: 'article',
                                article: { articleId: 42, title: 'Заголовок страницы' },
                            }),
                        ),
                    ),
            ],
        ])('should not retitle %s', (_page, open) => {
            openPicture(PICTURE);
            open();

            changedPictureSubject.next({ ...PICTURE, title: 'Новая подпись' });

            expect(spectator.service.pageTitle()).toBe('Заголовок страницы');
        });

        it('should not name a picture that was not found', () => {
            openPicture(PICTURE);

            openPicture('not-found');

            expect(spectator.service.pageTitle()).toBe('Древо');
        });
    });
});
