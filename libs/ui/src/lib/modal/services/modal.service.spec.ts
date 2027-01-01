import { Component, createEnvironmentInjector, DestroyRef, EnvironmentInjector, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import {
    NavigationSkipped,
    NavigationSkippedCode,
    NavigationStart,
    provideRouter,
    RedirectCommand,
    ResolveStart,
    Router,
    RouterOutlet,
} from '@angular/router';
import { expectObjectLike } from '@drevo-web/shared/testing';
import { createComponentFactory, createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { filter, firstValueFrom, NEVER, Subject } from 'rxjs';
import { ModalContainerComponent } from '../components/modal-container.component';
import { ModalConfig } from '../models/modal.types';
import { ModalService } from './modal.service';

@Component({ selector: 'ui-test-modal', template: '', standalone: true })
class TestModalComponent {}

describe('ModalService', () => {
    let spectator: SpectatorService<ModalService>;
    let dialogMock: jest.Mocked<MatDialog>;
    let dialogRefMock: jest.Mocked<MatDialogRef<ModalContainerComponent>>;
    let afterClosedSubject: Subject<unknown>;
    let beforeClosedSubject: Subject<unknown>;
    let routerEvents: Subject<unknown>;

    const createService = createServiceFactory({
        service: ModalService,
        mocks: [MatDialog],
    });

    beforeEach(() => {
        afterClosedSubject = new Subject();
        beforeClosedSubject = new Subject();
        routerEvents = new Subject();
        dialogRefMock = {
            afterClosed: jest.fn().mockReturnValue(afterClosedSubject.asObservable()),
            beforeClosed: jest.fn().mockReturnValue(beforeClosedSubject.asObservable()),
            close: jest.fn(),
        } as unknown as jest.Mocked<MatDialogRef<ModalContainerComponent>>;

        const router = { events: routerEvents, currentNavigation: () => null };
        spectator = createService({ providers: [{ provide: Router, useValue: router }] });
        dialogMock = spectator.inject(MatDialog);
        dialogMock.open.mockReturnValue(dialogRefMock);
    });

    afterEach(() => {
        afterClosedSubject.complete();
    });

    const mockLoader = () => Promise.resolve(TestModalComponent);

    describe('open', () => {
        it('should open dialog with default configuration', () => {
            spectator.service.open(mockLoader);

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    data: {
                        loader: mockLoader,
                        data: undefined,
                    },
                    width: '500px',
                    maxWidth: '90vw',
                    maxHeight: '90vh',
                    disableClose: false,
                    panelClass: ['ui-modal-panel'],
                    autoFocus: 'first-tabbable',
                    restoreFocus: true,
                }),
            );
        });

        it('should open dialog with custom data', () => {
            const customData = { userId: 123, name: 'Test' };

            spectator.service.open(mockLoader, { data: customData });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    data: {
                        loader: mockLoader,
                        data: customData,
                    },
                }),
            );
        });

        it('should apply custom width configuration', () => {
            const config: ModalConfig = {
                width: '800px',
                minWidth: '400px',
                maxWidth: '1200px',
            };

            spectator.service.open(mockLoader, config);

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    width: '800px',
                    minWidth: '400px',
                    maxWidth: '1200px',
                }),
            );
        });

        it('should add no-border class when border is false', () => {
            spectator.service.open(mockLoader, { border: false });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    panelClass: ['ui-modal-panel', 'ui-modal-no-border'],
                }),
            );
        });

        it('should anchor to the bottom as a full-width sheet when position is bottom', () => {
            spectator.service.open(mockLoader, { position: 'bottom' });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    width: '100vw',
                    maxWidth: '100vw',
                    maxHeight: '66.67vh',
                    position: { bottom: '0' },
                    enterAnimationDuration: '280ms',
                    exitAnimationDuration: '220ms',
                    panelClass: ['ui-modal-panel', 'ui-modal-bottom-sheet'],
                }),
            );
        });

        it('should cover the whole viewport when position is fullscreen', () => {
            spectator.service.open(mockLoader, { position: 'fullscreen' });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    width: '100vw',
                    maxWidth: '100vw',
                    height: '100dvh',
                    maxHeight: '100dvh',
                    position: undefined,
                    enterAnimationDuration: undefined,
                    panelClass: ['ui-modal-panel', 'ui-modal-fullscreen'],
                }),
            );
        });

        it('should keep centered defaults when position is not set', () => {
            spectator.service.open(mockLoader);

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    maxHeight: '90vh',
                    position: undefined,
                    panelClass: ['ui-modal-panel'],
                }),
            );
        });

        it('should combine no-border and bottom-sheet classes', () => {
            spectator.service.open(mockLoader, { position: 'bottom', border: false });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    panelClass: ['ui-modal-panel', 'ui-modal-no-border', 'ui-modal-bottom-sheet'],
                }),
            );
        });

        it('should apply disableClose option', () => {
            spectator.service.open(mockLoader, { disableClose: true });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    disableClose: true,
                }),
            );
        });

        it('should return observable that emits on dialog close', () => {
            const result$ = spectator.service.open<void, string>(mockLoader);
            const results: (string | undefined)[] = [];

            result$.subscribe(value => results.push(value));

            afterClosedSubject.next('result-value');
            afterClosedSubject.complete();

            expect(results).toEqual(['result-value']);
        });

        it('should return observable that emits undefined when closed without result', () => {
            const result$ = spectator.service.open(mockLoader);
            const results: unknown[] = [];

            result$.subscribe(value => results.push(value));

            afterClosedSubject.next(undefined);
            afterClosedSubject.complete();

            expect(results).toEqual([undefined]);
        });
    });

    describe('openWithRef', () => {
        it('should open dialog and return closed observable and ref', () => {
            const { closed, ref } = spectator.service.openWithRef(mockLoader);

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    data: {
                        loader: mockLoader,
                        data: undefined,
                    },
                }),
            );
            expect(closed).toBeDefined();
            expect(ref).toBeDefined();
            expect(ref.close).toBeDefined();
        });

        it('should open dialog with custom configuration', () => {
            const customData = { id: 1 };
            const config: ModalConfig<typeof customData> = {
                data: customData,
                width: '600px',
                disableClose: true,
            };

            spectator.service.openWithRef(mockLoader, config);

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    data: {
                        loader: mockLoader,
                        data: customData,
                    },
                    width: '600px',
                    disableClose: true,
                }),
            );
        });

        it('should allow closing dialog via ref without result', () => {
            const { ref } = spectator.service.openWithRef(mockLoader);

            ref.close();

            expect(dialogRefMock.close).toHaveBeenCalledWith(undefined);
        });

        it('should allow closing dialog via ref with result', () => {
            const { ref } = spectator.service.openWithRef<void, string>(mockLoader);

            ref.close('success');

            expect(dialogRefMock.close).toHaveBeenCalledWith('success');
        });

        it('should emit result through closed observable', () => {
            const { closed } = spectator.service.openWithRef<void, number>(mockLoader);
            const results: (number | undefined)[] = [];

            closed.subscribe(value => results.push(value));

            afterClosedSubject.next(42);
            afterClosedSubject.complete();

            expect(results).toEqual([42]);
        });
    });

    describe('on router navigation', () => {
        it('should close the dialog once a link in it leads elsewhere', () => {
            spectator.service.open(mockLoader);

            routerEvents.next(new NavigationStart(1, '/articles/43'));

            expect(dialogRefMock.close).toHaveBeenCalledWith();
        });

        it('should close the dialog once a link in it leads to the page under it, which the router only skips', () => {
            spectator.service.openWithRef(mockLoader);

            routerEvents.next(
                new NavigationSkipped(1, '/articles/42', 'same URL', NavigationSkippedCode.IgnoredSameUrlNavigation),
            );

            expect(dialogRefMock.close).toHaveBeenCalledWith();
        });

        it('should keep the result of a dialog that has begun to close', () => {
            spectator.service.open(mockLoader);

            beforeClosedSubject.next('confirm');
            routerEvents.next(new NavigationStart(1, '/articles/43'));

            expect(dialogRefMock.close).not.toHaveBeenCalled();
        });
    });

    describe('type safety', () => {
        it('should preserve data type through configuration', () => {
            interface CustomData {
                userId: number;
                permissions: string[];
            }

            const data: CustomData = {
                userId: 123,
                permissions: ['read', 'write'],
            };

            spectator.service.open<CustomData>(mockLoader, { data });

            expect(dialogMock.open).toHaveBeenCalledWith(
                ModalContainerComponent,
                expect.objectContaining({
                    data: expectObjectLike<{ data: CustomData }>({ data }),
                }),
            );
        });
    });
});

const loadTestModal = () => Promise.resolve(TestModalComponent);

@Component({ selector: 'ui-test-root', imports: [RouterOutlet], template: '<router-outlet />' })
class TestRootComponent {}

@Component({ selector: 'ui-test-page', template: '' })
class TestPageComponent {}

@Component({ selector: 'ui-test-asking-page', template: '' })
class TestAskingPageComponent {
    constructor() {
        inject(ModalService).open(loadTestModal);
    }
}

describe('ModalService while the router loads a page', () => {
    let modal: ModalService;
    let router: Router;
    let close: jest.Mock;
    let beforeClosed: Subject<void>;
    /** Stands for a part of the layout that opens a dialog of its own. */
    let owner: EnvironmentInjector;
    /** What the page being loaded waits for. */
    let answer: Subject<string | RedirectCommand>;

    const createRoot = createComponentFactory({
        component: TestRootComponent,
        providers: [
            provideRouter([
                { path: 'first', component: TestPageComponent },
                { path: 'moved-to', component: TestPageComponent },
                { path: 'next', component: TestPageComponent, resolve: { page: () => answer } },
                { path: 'asking', component: TestAskingPageComponent, resolve: { page: () => answer } },
            ]),
        ],
    });

    beforeEach(async () => {
        answer = new Subject();
        close = jest.fn();
        beforeClosed = new Subject();
        const dialogRef = { afterClosed: () => NEVER, beforeClosed: () => beforeClosed, close };
        const spectator = createRoot({
            providers: [{ provide: MatDialog, useValue: { open: () => dialogRef } }],
        });
        modal = spectator.inject(ModalService);
        router = spectator.inject(Router);
        owner = createEnvironmentInjector([], spectator.inject(EnvironmentInjector));
        await router.navigateByUrl('/first');
    });

    /** Leaves the first page for another one, which then waits for `answer`. */
    async function startLoading(url: string): Promise<{ readonly settled: Promise<unknown> }> {
        const waiting = firstValueFrom(router.events.pipe(filter(event => event instanceof ResolveStart)));
        const settled = router.navigateByUrl(url).catch((error: unknown) => error);
        await waiting;
        return { settled };
    }

    it('should close a dialog of the page being left once the next one takes its place', async () => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal);
        expect(close).not.toHaveBeenCalled();

        answer.next('page');
        await settled;

        expect(router.url).toBe('/next');
        expect(close).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['fails to load', () => answer.error(new Error('timeout'))],
        ['is given up', () => answer.complete()],
    ])('should keep the dialog when the next page %s, as its own page stays', async (_case, end) => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal);

        end();
        await settled;

        expect(router.url).toBe('/first');
        expect(close).not.toHaveBeenCalled();
    });

    it('should close the dialog once the page the next one redirects to takes its place', async () => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal);

        answer.next(new RedirectCommand(router.parseUrl('/moved-to')));
        await settled;

        expect(router.url).toBe('/moved-to');
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('should keep the dialog when the next page redirects to the one on screen', async () => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal);

        answer.next(new RedirectCommand(router.parseUrl('/first')));
        await settled;

        expect(router.url).toBe('/first');
        expect(close).not.toHaveBeenCalled();
    });

    it('should keep a dialog the next page opens as it is put up', async () => {
        const { settled } = await startLoading('/asking');

        answer.next('page');
        await settled;

        expect(router.url).toBe('/asking');
        expect(close).not.toHaveBeenCalled();
    });

    it('should keep a dialog with an owner as the page arrives through a redirect', async () => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal, { owner: owner.get(DestroyRef) });

        answer.next(new RedirectCommand(router.parseUrl('/moved-to')));
        await settled;

        expect(router.url).toBe('/moved-to');
        expect(close).not.toHaveBeenCalled();
    });

    it('should keep a dialog with an owner as the page arrives, and close it on the next navigation', async () => {
        const { settled } = await startLoading('/next');
        modal.open(loadTestModal, { owner: owner.get(DestroyRef) });

        answer.next('page');
        await settled;
        expect(router.url).toBe('/next');
        expect(close).not.toHaveBeenCalled();

        await router.navigateByUrl('/first');
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('should close a dialog with an owner once the owner is gone', () => {
        modal.open(loadTestModal, { owner: owner.get(DestroyRef) });
        expect(close).not.toHaveBeenCalled();

        owner.destroy();

        expect(close).toHaveBeenCalledTimes(1);
    });

    it('should keep the result of a dialog that has begun to close when its owner goes', () => {
        modal.open(loadTestModal, { owner: owner.get(DestroyRef) });

        beforeClosed.next();
        owner.destroy();

        expect(close).not.toHaveBeenCalled();
    });
});
