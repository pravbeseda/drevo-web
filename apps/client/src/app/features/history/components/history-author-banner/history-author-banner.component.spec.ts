import { HistoryAuthorBannerComponent } from './history-author-banner.component';
import { UserProfileService } from '../../../../services/users/user-profile.service';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { UserProfile } from '@drevo-web/shared';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Observable, of, Subject, throwError } from 'rxjs';

const profile: UserProfile = {
    login: 'nikolaya',
    name: 'Николай А.',
    totals: { articleEdits: 0, articleEditsPending: 0, newsEdits: 0, newsEditsPending: 0, forumMessages: 0 },
    activity: [],
};

describe('HistoryAuthorBannerComponent', () => {
    let spectator: Spectator<HistoryAuthorBannerComponent>;

    const createComponent = createComponentFactory({
        component: HistoryAuthorBannerComponent,
        providers: [mockLoggerProvider()],
        detectChanges: false,
    });

    function render(answer: Observable<UserProfile>): void {
        spectator = createComponent({
            providers: [mockProvider(UserProfileService, { getByLogin: jest.fn(() => answer) })],
        });
        spectator.setInput('login', 'nikolaya');
        spectator.detectChanges();
    }

    const label = (): string | undefined =>
        spectator.query('[data-testid="history-author-banner"]')?.textContent.replace(/\s+/g, ' ').trim();

    it('should name whose versions are listed', () => {
        render(of(profile));

        expect(label()).toBe('Правки участника: Николай А.');
    });

    it('should ask for the name quietly, by the login', () => {
        render(of(profile));

        const service = spectator.inject(UserProfileService);
        expect(service.getByLogin).toHaveBeenCalledWith('nikolaya', expect.anything());
        const context = service.getByLogin.mock.calls[0][1];
        expect(context?.get(SKIP_ERROR_NOTIFICATION)).toBe(true);
    });

    it('should name the login until the name arrives', () => {
        render(new Subject<UserProfile>());

        expect(label()).toBe('Правки участника: nikolaya');
    });

    it('should keep the login when the name cannot be had', () => {
        render(throwError(() => new Error('boom')));

        expect(label()).toBe('Правки участника: nikolaya');
    });

    it('should ask to list every author again from the close button', () => {
        render(of(profile));
        const cleared = jest.fn();
        spectator.output('cleared').subscribe(cleared);

        spectator.click('[data-testid="history-author-clear"]');

        expect(cleared).toHaveBeenCalled();
    });
});
