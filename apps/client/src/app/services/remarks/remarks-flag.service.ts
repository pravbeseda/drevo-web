import { inject, Injectable, signal } from '@angular/core';
import { LoggerService, StorageService, WINDOW } from '@drevo-web/core';

export const REMARKS_FLAG_STORAGE_KEY = 'drevo-remarks';

const ADDRESS_PARAMETER = 'remarks';
const ON = 'on';
const OFF = 'off';

/** Whether the reader has turned on the remarks on an edit, which are on trial. Holds for one browser. */
@Injectable({
    providedIn: 'root',
})
export class RemarksFlagService {
    private readonly storage = inject(StorageService);
    private readonly window = inject(WINDOW);
    private readonly logger = inject(LoggerService).withContext('RemarksFlagService');

    private readonly _isOn = signal(this.storage.getString(REMARKS_FLAG_STORAGE_KEY) === ON);
    readonly isOn = this._isOn.asReadonly();

    /**
     * Obeys `?remarks=on` and `?remarks=off` of the address the app was opened at, the way to turn the
     * remarks on without a console, and takes the parameter out: a reload or a forwarded link must not
     * turn them again.
     */
    followAddress(): void {
        if (!this.window) {
            return;
        }
        const { location, history } = this.window;
        const url = new URL(location.href);
        const value = url.searchParams.get(ADDRESS_PARAMETER) ?? undefined;
        if (value === undefined) {
            return;
        }

        url.searchParams.delete(ADDRESS_PARAMETER);
        history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
        if (value === ON || value === OFF) {
            this.turn(value);
        }
    }

    private turn(value: typeof ON | typeof OFF): void {
        if (value === ON) {
            this.storage.setString(REMARKS_FLAG_STORAGE_KEY, ON);
        } else {
            this.storage.remove(REMARKS_FLAG_STORAGE_KEY);
        }
        this._isOn.set(value === ON);
        this.logger.info('Remarks turned', { value });
    }
}
