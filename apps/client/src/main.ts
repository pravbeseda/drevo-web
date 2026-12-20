import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { browserConfig } from './app/app.config.browser';
import { sentryOptions } from './app/sentry-options';
import { environment } from './environments/environment';
import { mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import * as Sentry from '@sentry/angular';

// Initialize Sentry as early as possible for global error catching
if (environment.sentryDsn && environment.production) {
    Sentry.init(sentryOptions(window.location.hostname));
}

// Merge base config with browser-specific providers (Sentry ErrorHandler, TraceService)
const config = mergeApplicationConfig(appConfig, browserConfig);

bootstrapApplication(AppComponent, config).catch((err: unknown) => console.error(err));
