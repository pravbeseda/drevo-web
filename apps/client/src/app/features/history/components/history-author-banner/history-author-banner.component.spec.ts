import { HistoryAuthorBannerComponent } from './history-author-banner.component';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

describe('HistoryAuthorBannerComponent', () => {
    let spectator: Spectator<HistoryAuthorBannerComponent>;

    const createComponent = createComponentFactory(HistoryAuthorBannerComponent);

    beforeEach(() => (spectator = createComponent({ props: { name: 'Николай А.' } })));

    it('should name whose versions are listed', () => {
        const label = spectator.query('[data-testid="history-author-banner"]')?.textContent;

        expect(label?.replace(/\s+/g, ' ').trim()).toBe('Правки участника: Николай А.');
    });

    it('should ask to list every author again from the close button', () => {
        const cleared = jest.fn();
        spectator.output('cleared').subscribe(cleared);

        spectator.click('[data-testid="history-author-clear"]');

        expect(cleared).toHaveBeenCalled();
    });
});
