import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { authInterceptorProvider } from './interceptors/auth.interceptor';
import { ChunkErrorHandler } from './services/app-update/chunk-error-handler';
import { AuthService } from './services/auth/auth.service';
import { PageTitleStrategy } from './services/page-title.strategy';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { ApplicationConfig, ErrorHandler, inject, provideZonelessChangeDetection } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import {
    DRAFT_USER_ID_PROVIDER,
    errorNotificationInterceptorProvider,
    loginUnavailableRetryInterceptorProvider,
    provideLogProductionMode,
    provideLogProviders,
    createIndexedDBLogProvider,
    createSentryLogProvider,
} from '@drevo-web/core';
import { getTopicIconPath, TOPICS } from '@drevo-web/shared';
import { provideSvgIcons } from '@drevo-web/ui/providers';

// Build log providers array based on environment
const logProviders = [
    createIndexedDBLogProvider(),
    ...(environment.sentryDsn ? [createSentryLogProvider(environment.production, true)] : []),
];

export const appConfig: ApplicationConfig = {
    providers: [
        provideClientHydration(withEventReplay()),
        provideZonelessChangeDetection(),
        provideRouter(appRoutes, withComponentInputBinding()),
        provideHttpClient(withInterceptorsFromDi()),
        // Outermost first: the toast must see only the error left after the retries.
        errorNotificationInterceptorProvider,
        loginUnavailableRetryInterceptorProvider,
        authInterceptorProvider,
        { provide: ErrorHandler, useClass: ChunkErrorHandler },
        PageTitleStrategy,
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
        {
            provide: DRAFT_USER_ID_PROVIDER,
            useFactory: () => {
                const authService = inject(AuthService);
                return () => authService.currentUser?.login;
            },
        },
        // SVG icons registration
        provideSvgIcons(TOPICS.map(t => ({ name: t.icon, url: getTopicIconPath(t.icon) }))),
        // Logging configuration
        provideLogProductionMode(environment.production),
        provideLogProviders(logProviders),
    ],
};
