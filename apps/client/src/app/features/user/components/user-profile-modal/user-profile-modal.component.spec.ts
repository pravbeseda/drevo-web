import { UserProfileModalComponent } from './user-profile-modal.component';
import { ArticleService } from '../../../../services/articles/article.service';
import { UserProfileService } from '../../../../services/users/user-profile.service';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationSkipped, NavigationSkippedCode, provideRouter, Router } from '@angular/router';
import { SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { UserProfile } from '@drevo-web/shared';
import { MODAL_DATA } from '@drevo-web/ui/modal';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';

const profile: UserProfile = {
    login: 'nikolaya',
    name: 'Николай А.',
    totals: { articleEdits: 0, articleEditsPending: 0, newsEdits: 0, newsEditsPending: 0, forumMessages: 0 },
    activity: [],
};

describe('UserProfileModalComponent', () => {
    let spectator: Spectator<UserProfileModalComponent>;
    let close: jest.Mock;

    const createComponent = createComponentFactory({
        component: UserProfileModalComponent,
        providers: [
            provideRouter([{ path: '**', children: [] }]),
            mockLoggerProvider(),
            // The recent edits load on their own; their spec covers them.
            mockProvider(ArticleService, { getArticlesHistory: () => EMPTY }),
        ],
        detectChanges: false,
    });

    function render(answer: Observable<UserProfile>): void {
        close = jest.fn();
        spectator = createComponent({
            providers: [
                { provide: MODAL_DATA, useValue: { data: { name: 'Николай А.' }, close } },
                mockProvider(UserProfileService, { getByName: jest.fn(() => answer) }),
            ],
        });
        spectator.detectChanges();
    }

    it('should load the profile by the name it was opened with, keeping a 404 away from the toast', () => {
        render(of(profile));

        const service = spectator.inject(UserProfileService);
        expect(service.getByName).toHaveBeenCalledWith('Николай А.', expect.anything());
        const context = service.getByName.mock.calls[0][1];
        expect(context?.get(SKIP_ERROR_FOR_STATUSES)).toEqual([404]);
    });

    it('should show the profile and a link to the user page', () => {
        render(of(profile));

        expect(spectator.query('app-user-profile')).toExist();
        expect(spectator.query('[data-testid="user-profile-page-link"]')).toHaveAttribute('href', '/users/nikolaya');
    });

    it('should keep a login with a slash, a space or Cyrillic in one segment of the page link', () => {
        render(of({ ...profile, login: 'a/b Иван' }));

        expect(spectator.query('[data-testid="user-profile-page-link"]')).toHaveAttribute(
            'href',
            `/users/${encodeURIComponent('a/b Иван')}`,
        );
    });

    it('should show a spinner until the profile arrives', () => {
        render(new Subject<UserProfile>());

        expect(spectator.query('ui-spinner')).toExist();
        expect(spectator.query('app-user-profile')).not.toExist();
        expect(spectator.query('[data-testid="user-profile-page-link"]')).not.toExist();
    });

    it('should say the user is not found', () => {
        render(throwError(() => new HttpErrorResponse({ status: 404 })));

        expect(spectator.query('[data-testid="user-profile-modal-not-found"]')).toHaveText(
            'Пользователь «Николай А.» не найден',
        );
    });

    it('should say the profile failed to load', () => {
        render(throwError(() => new HttpErrorResponse({ status: 500 })));

        expect(spectator.query('[data-testid="user-profile-modal-error"]')).toHaveText('Не удалось загрузить профиль');
    });

    it('should close on the close button', () => {
        render(of(profile));

        spectator.click('[data-testid="user-profile-modal-close"]');

        expect(close).toHaveBeenCalled();
    });

    it('should close as soon as a link inside takes the reader elsewhere', async () => {
        render(of(profile));

        await spectator.inject(Router).navigateByUrl('/users/nikolaya');

        expect(close).toHaveBeenCalled();
    });

    it('should close when a link inside leads to the page it is already open over', () => {
        // The router answers a navigation to the current URL with NavigationSkipped, never NavigationStart.
        const events = new Subject<NavigationSkipped>();
        close = jest.fn();
        spectator = createComponent({
            providers: [
                { provide: MODAL_DATA, useValue: { data: { name: 'Николай А.' }, close } },
                mockProvider(UserProfileService, { getByName: () => new Subject<UserProfile>() }),
                { provide: Router, useValue: { events } },
            ],
        });
        spectator.detectChanges();

        events.next(
            new NavigationSkipped(1, '/history/articles', 'same URL', NavigationSkippedCode.IgnoredSameUrlNavigation),
        );

        expect(close).toHaveBeenCalled();
    });

    it('should stay open while nothing navigates', () => {
        render(of(profile));

        expect(close).not.toHaveBeenCalled();
    });
});
