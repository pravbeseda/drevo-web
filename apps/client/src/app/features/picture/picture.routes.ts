import { pictureResolver } from './resolvers/picture.resolver';
import { Route } from '@angular/router';

export const PICTURES_ROUTES: Route[] = [
    {
        path: '',
        title: 'Иллюстрации',
        loadComponent: () => import('./pages/picture-page/picture-page.component').then(m => m.PicturePageComponent),
    },
    {
        // Ahead of `:id`, which would read `new` as an id.
        path: 'new',
        title: 'Новая иллюстрация',
        loadComponent: () =>
            import('./pages/picture-upload/picture-upload.component').then(m => m.PictureUploadComponent),
    },
    {
        path: ':id',
        loadComponent: () =>
            import('./pages/picture-detail/picture-detail.component').then(m => m.PictureDetailComponent),
        resolve: { picture: pictureResolver },
        data: { titleSource: 'picture', titlePrefix: '🖼️' },
    },
];
