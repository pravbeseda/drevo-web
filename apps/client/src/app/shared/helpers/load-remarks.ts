import { RemarksFlagService } from '../../services/remarks/remarks-flag.service';
import { ErrorHandler, inject, Signal, signal, Type } from '@angular/core';

/**
 * The component of the remarks, whose code `load` fetches only for a reader who has turned them on. Called
 * in an injection context. Not `@defer`: its failure says nothing of the chunk, and the prompt to reload
 * the page would not come.
 */
export function loadRemarks(load: () => Promise<Type<unknown>>): Signal<Type<unknown> | undefined> {
    const component = signal<Type<unknown> | undefined>(undefined);
    const errorHandler = inject(ErrorHandler);
    if (inject(RemarksFlagService).isOn()) {
        load().then(
            loaded => component.set(loaded),
            (error: unknown) => errorHandler.handleError(error),
        );
    }
    return component.asReadonly();
}
