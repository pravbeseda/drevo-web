import { RemarksFlagService } from '../../services/remarks/remarks-flag.service';
import { loadRemarks } from './load-remarks';
import { Component, ErrorHandler, Injectable, signal, Type } from '@angular/core';
import { createServiceFactory } from '@ngneat/spectator/jest';

@Component({ template: '' })
class RemarksStub {}

const isOn = signal(false);
const load = jest.fn<Promise<Type<unknown>>, []>();

@Injectable()
class PageStub {
    readonly remarks = loadRemarks(load);
}

describe('loadRemarks', () => {
    const handleError = jest.fn();
    const createService = createServiceFactory({
        service: PageStub,
        providers: [
            { provide: RemarksFlagService, useValue: { isOn } },
            { provide: ErrorHandler, useValue: { handleError } },
        ],
    });
    const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

    beforeEach(() => jest.clearAllMocks());

    it('should load no code while the remarks are off', async () => {
        isOn.set(false);

        const { service } = createService();
        await settle();

        expect(load).not.toHaveBeenCalled();
        expect(service.remarks()).toBeUndefined();
    });

    it('should give the component once its code has come', async () => {
        isOn.set(true);
        load.mockResolvedValue(RemarksStub);

        const { service } = createService();
        expect(service.remarks()).toBeUndefined();
        await settle();

        expect(service.remarks()).toBe(RemarksStub);
    });

    it('should hand a chunk that did not load to the error handler, which offers to reload the page', async () => {
        isOn.set(true);
        const error = new Error('Failed to fetch dynamically imported module');
        load.mockRejectedValue(error);

        const { service } = createService();
        await settle();

        expect(handleError).toHaveBeenCalledWith(error);
        expect(service.remarks()).toBeUndefined();
    });
});
