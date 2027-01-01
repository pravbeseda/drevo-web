import { DestroyRef, Type } from '@angular/core';

export type LazyComponentLoader<T> = () => Promise<Type<T>>;

/** @public Named for consumers of the exported `ModalConfig.position`. */
export type ModalPosition = 'center' | 'bottom' | 'fullscreen';

export interface ModalConfig<TData = unknown> {
    data?: TData;
    width?: string;
    minWidth?: string;
    maxWidth?: string;
    height?: string;
    disableClose?: boolean;
    border?: boolean;
    /**
     * What the modal belongs to when that is not the page, such as the header: the modal closes as its owner goes,
     * and stays when a page that was loading as it opened arrives. The next navigation closes it like any other.
     */
    readonly owner?: DestroyRef;
    /**
     * Where the modal is anchored. `center` (default) is a centered dialog;
     * `bottom` is a full-width sheet pinned to the bottom of the viewport,
     * growing with its content up to two thirds of the screen height;
     * `fullscreen` covers the whole viewport, edge to edge.
     */
    position?: ModalPosition;
}

export interface ModalRef<TResult = unknown> {
    close(result?: TResult): void;
}

export interface ModalData<TData = unknown, TResult = unknown> {
    data: TData;
    close: (result?: TResult) => void;
}
