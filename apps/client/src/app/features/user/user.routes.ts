import { userProfileResolver } from './resolvers/user-profile.resolver';
import { Route } from '@angular/router';

export const USER_ROUTES: Route[] = [
    {
        path: ':login',
        loadComponent: () => import('./pages/user-page/user-page.component').then(m => m.UserPageComponent),
        // The key must be `profile` — PageTitleStrategy reads data[titleSource].
        resolve: { profile: userProfileResolver },
        data: { titleSource: 'profile' },
    },
];
