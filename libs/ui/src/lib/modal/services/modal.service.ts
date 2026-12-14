import { ModalContainerComponent } from '../components/modal-container.component';
import { LazyComponentLoader, ModalConfig, ModalPosition, ModalRef } from '../models/modal.types';
import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { NavigationSkipped, NavigationStart, Router } from '@angular/router';
import { filter, Observable, take, takeUntil } from 'rxjs';

interface PositionLayout {
    readonly width: string;
    readonly maxWidth: string;
    readonly height?: string;
    readonly maxHeight: string;
    readonly panelClass?: string;
}

const VIEWPORT_WIDTH = '100vw';
// `dvh` follows a mobile browser's collapsing toolbars, where `vh` would run past the visible area.
const VIEWPORT_HEIGHT = '100dvh';
const POSITION_LAYOUT: Readonly<Record<ModalPosition, PositionLayout>> = {
    center: { width: '500px', maxWidth: '90vw', maxHeight: '90vh' },
    bottom: {
        width: VIEWPORT_WIDTH,
        maxWidth: VIEWPORT_WIDTH,
        maxHeight: '66.67vh',
        panelClass: 'ui-modal-bottom-sheet',
    },
    fullscreen: {
        width: VIEWPORT_WIDTH,
        maxWidth: VIEWPORT_WIDTH,
        height: VIEWPORT_HEIGHT,
        maxHeight: VIEWPORT_HEIGHT,
        panelClass: 'ui-modal-fullscreen',
    },
};
// Enter is driven by CSS keyframes (see `_modal.scss`); this only needs to keep
// the dialog element alive long enough. Exit is the dialog's own transform
// transition — the default 75ms reads as an abrupt snap, so slow it down.
const BOTTOM_SHEET_ENTER_DURATION = '280ms';
const BOTTOM_SHEET_EXIT_DURATION = '220ms';

@Injectable({ providedIn: 'root' })
export class ModalService {
    private readonly dialog = inject(MatDialog);
    private readonly router = inject(Router);

    open<TData = unknown, TResult = unknown>(
        loader: LazyComponentLoader<unknown>,
        config: ModalConfig<TData> = {},
    ): Observable<TResult | undefined> {
        return this.openDialog<TData, TResult>(loader, config).afterClosed();
    }

    openWithRef<TData = unknown, TResult = unknown>(
        loader: LazyComponentLoader<unknown>,
        config: ModalConfig<TData> = {},
    ): { closed: Observable<TResult | undefined>; ref: ModalRef<TResult> } {
        const dialogRef = this.openDialog<TData, TResult>(loader, config);

        return {
            closed: dialogRef.afterClosed(),
            ref: {
                close: (result?: TResult) => dialogRef.close(result),
            },
        };
    }

    private openDialog<TData, TResult>(
        loader: LazyComponentLoader<unknown>,
        config: ModalConfig<TData>,
    ): MatDialogRef<ModalContainerComponent<TData, TResult>, TResult> {
        const dialogRef = this.dialog.open<ModalContainerComponent<TData, TResult>, unknown, TResult>(
            ModalContainerComponent,
            this.buildDialogConfig(loader, config),
        );
        this.closeOnNavigation(dialogRef);
        return dialogRef;
    }

    /**
     * MatDialog's own `closeOnNavigation` hears only back and forward, so a link in a dialog would
     * change the page under it and leave the dialog over a page it no longer belongs to.
     * A link to the page under the dialog navigates nowhere: the router only reports it skipped.
     */
    private closeOnNavigation(dialogRef: MatDialogRef<unknown>): void {
        this.router.events
            .pipe(
                filter(event => event instanceof NavigationStart || event instanceof NavigationSkipped),
                take(1),
                // Once a close has begun, a second one would replace the result it carries.
                takeUntil(dialogRef.beforeClosed()),
            )
            .subscribe(() => dialogRef.close());
    }

    private buildDialogConfig<TData>(
        loader: LazyComponentLoader<unknown>,
        config: ModalConfig<TData>,
    ): MatDialogConfig {
        const isBottom = config.position === 'bottom';
        const layout = POSITION_LAYOUT[config.position ?? 'center'];

        const panelClass = ['ui-modal-panel'];
        if (!(config.border ?? true)) {
            panelClass.push('ui-modal-no-border');
        }
        if (layout.panelClass) {
            panelClass.push(layout.panelClass);
        }

        return {
            data: {
                loader,
                data: config.data,
            },
            width: config.width ?? layout.width,
            minWidth: config.minWidth,
            maxWidth: config.maxWidth ?? layout.maxWidth,
            height: config.height ?? layout.height,
            maxHeight: layout.maxHeight,
            position: isBottom ? { bottom: '0' } : undefined,
            enterAnimationDuration: isBottom ? BOTTOM_SHEET_ENTER_DURATION : undefined,
            exitAnimationDuration: isBottom ? BOTTOM_SHEET_EXIT_DURATION : undefined,
            disableClose: config.disableClose ?? false,
            panelClass,
            backdropClass: ['cdk-overlay-dark-backdrop', 'ui-modal-backdrop'],
            autoFocus: 'first-tabbable',
            restoreFocus: true,
        };
    }
}
