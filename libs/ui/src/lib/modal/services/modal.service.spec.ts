import { Component } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { NavigationEnd, NavigationSkipped, NavigationSkippedCode, NavigationStart, Router } from '@angular/router';
import { expectObjectLike } from '@drevo-web/shared/testing';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { Subject } from 'rxjs';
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

        spectator = createService({ providers: [{ provide: Router, useValue: { events: routerEvents } }] });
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

        it('should stay open through the end of the navigation it was opened in', () => {
            spectator.service.open(mockLoader);

            routerEvents.next(new NavigationEnd(1, '/articles/42', '/articles/42'));

            expect(dialogRefMock.close).not.toHaveBeenCalled();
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
