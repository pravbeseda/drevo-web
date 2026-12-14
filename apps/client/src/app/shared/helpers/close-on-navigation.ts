import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationSkipped, NavigationStart, Router } from '@angular/router';
import { filter, take } from 'rxjs';

/**
 * Closes a dialog once the router leaves: a dialog stays over the page it was opened
 * on, so any link inside it, or in a dialog opened from it, leads away from both.
 * A link to the page under the dialog navigates nowhere: the router only reports it skipped.
 * Call it in an injection context, from the dialog's constructor.
 *
 * shortcut: only the dialogs that call it close, the footnote one does not; #628 moves this into `ModalService`.
 */
export function closeOnNavigation(close: () => void): void {
    inject(Router)
        .events.pipe(
            filter(event => event instanceof NavigationStart || event instanceof NavigationSkipped),
            take(1),
            takeUntilDestroyed(),
        )
        .subscribe(() => close());
}
