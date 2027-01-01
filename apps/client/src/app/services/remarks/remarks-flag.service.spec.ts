import { REMARKS_FLAG_STORAGE_KEY, RemarksFlagService } from './remarks-flag.service';
import { StorageService, WINDOW } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';

describe('RemarksFlagService', () => {
    let spectator: SpectatorService<RemarksFlagService>;
    let storage: jest.Mocked<StorageService>;
    const replaceState = jest.fn();

    const createService = createServiceFactory({
        service: RemarksFlagService,
        providers: [mockLoggerProvider()],
    });

    const create = (stored?: string, href = 'https://app.drevo-info.ru/articles/5'): void => {
        replaceState.mockClear();
        spectator = createService({
            providers: [
                mockProvider(StorageService, { getString: jest.fn().mockReturnValue(stored) }),
                { provide: WINDOW, useValue: { location: { href }, history: { state: { id: 1 }, replaceState } } },
            ],
        });
        storage = spectator.inject(StorageService);
    };

    it.each([
        ['on', true],
        ['off', false],
        ['"on"', false],
        ['true', false],
        [undefined, false],
    ])('should read a stored %s as %s', (stored, isOn) => {
        create(stored);

        expect(spectator.service.isOn()).toBe(isOn);
        expect(storage.getString).toHaveBeenCalledWith(REMARKS_FLAG_STORAGE_KEY);
    });

    it('should be turned on by the address and take the parameter out of it, keeping the rest', () => {
        create(undefined, 'https://app.drevo-info.ru/articles/5/version/7?page=2&remarks=on#note1');

        spectator.service.followAddress();

        expect(spectator.service.isOn()).toBe(true);
        expect(storage.setString).toHaveBeenCalledWith(REMARKS_FLAG_STORAGE_KEY, 'on');
        expect(replaceState).toHaveBeenCalledWith({ id: 1 }, '', '/articles/5/version/7?page=2#note1');
    });

    it('should be turned off by the address and leave nothing in the browser', () => {
        create('on', 'https://app.drevo-info.ru/?remarks=off');

        spectator.service.followAddress();

        expect(spectator.service.isOn()).toBe(false);
        expect(storage.remove).toHaveBeenCalledWith(REMARKS_FLAG_STORAGE_KEY);
        expect(replaceState).toHaveBeenCalledWith({ id: 1 }, '', '/');
    });

    it('should clean the address of a value it does not know and change nothing', () => {
        create('on', 'https://app.drevo-info.ru/?remarks=maybe');

        spectator.service.followAddress();

        expect(spectator.service.isOn()).toBe(true);
        expect(storage.setString).not.toHaveBeenCalled();
        expect(storage.remove).not.toHaveBeenCalled();
        expect(replaceState).toHaveBeenCalledWith({ id: 1 }, '', '/');
    });

    it('should leave an address without the parameter alone', () => {
        create('on');

        spectator.service.followAddress();

        expect(spectator.service.isOn()).toBe(true);
        expect(replaceState).not.toHaveBeenCalled();
    });
});
