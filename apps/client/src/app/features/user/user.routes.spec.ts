import { UserPageComponent } from './pages/user-page/user-page.component';
import { userProfileResolver } from './resolvers/user-profile.resolver';
import { USER_ROUTES } from './user.routes';

describe('USER_ROUTES', () => {
    it('opens a user page by login and heads it with the name the profile resolves', async () => {
        const [page] = USER_ROUTES;

        expect(USER_ROUTES).toHaveLength(1);
        expect(page.path).toBe(':login');
        expect(page.resolve?.['profile']).toBe(userProfileResolver);
        expect(page.data).toEqual({ titleSource: 'profile' });
        expect(await page.loadComponent?.()).toBe(UserPageComponent);
    });
});
