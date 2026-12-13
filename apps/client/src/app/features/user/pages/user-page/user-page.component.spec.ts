import { UserPageComponent } from './user-page.component';
import { ArticleService } from '../../../../services/articles/article.service';
import { UserProfileResolveResult } from '../../resolvers/user-profile.resolver';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { UserProfile } from '@drevo-web/shared';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { EMPTY, of } from 'rxjs';

const profile: UserProfile = {
    login: 'nikolaya',
    name: 'Николай А.',
    totals: { articleEdits: 0, articleEditsPending: 0, newsEdits: 0, newsEditsPending: 0, forumMessages: 0 },
    activity: [],
};

describe('UserPageComponent', () => {
    let spectator: Spectator<UserPageComponent>;

    const createComponent = createComponentFactory({
        component: UserPageComponent,
        // The recent edits load on their own; their spec covers them.
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockProvider(ArticleService, { getArticlesHistory: () => EMPTY }),
        ],
        detectChanges: false,
    });

    function render(result: UserProfileResolveResult): void {
        spectator = createComponent({
            providers: [{ provide: ActivatedRoute, useValue: { data: of({ profile: result }) } }],
        });
        spectator.detectChanges();
    }

    it('should show the profile under its tab', () => {
        render({ title: profile.name, profile });

        expect(spectator.query('[data-testid="user-page"] app-user-profile')).toExist();
        expect(spectator.query('app-error')).not.toExist();
    });

    it('should offer the profile tab at the user address', () => {
        render({ title: profile.name, profile });

        expect(spectator.query('[data-testid="tab-profile"]')).toHaveAttribute('href', '/users/nikolaya');
    });

    it('should say the user is not found', () => {
        render('not-found');

        expect(spectator.query('[data-testid="user-not-found"]')).toExist();
        expect(spectator.query('[data-testid="user-page"]')).not.toExist();
    });

    it('should say the profile failed to load', () => {
        render('load-error');

        expect(spectator.query('[data-testid="user-load-error"]')).toExist();
        expect(spectator.query('[data-testid="user-page"]')).not.toExist();
    });
});
