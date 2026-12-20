import { environment } from '../environments/environment';
import { BUILD_INFO } from './shared/build-info';
import * as Sentry from '@sentry/angular';

const SENTRY_SENSITIVE_KEYS_DENY = { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] };

/** Every deployment ships the same production build, so only the host tells them apart. */
const HOST_ENVIRONMENTS: ReadonlyMap<string, string> = new Map([
    ['app.drevo-info.ru', 'production'],
    ['drevo-info.ru', 'production'],
    ['beta.drevo-info.ru', 'beta'],
]);

export function sentryOptions(hostname: string): Sentry.BrowserOptions {
    return {
        dsn: environment.sentryDsn,
        environment: HOST_ENVIRONMENTS.get(hostname) ?? hostname,
        release: BUILD_INFO.version,
        // SDK v11 attaches a stack to messages by default, and Sentry then titles and groups every
        // logged message by the logger's own frames instead of by its text
        attachStacktrace: false,
        integrations: [
            // Automatically capture unhandled errors and promise rejections
            Sentry.browserTracingIntegration(),
        ],
        // SDK v11 collects personal data by default; keep the v10 sendDefaultPii: false baseline
        dataCollection: {
            userInfo: false,
            cookies: false,
            httpHeaders: { request: SENTRY_SENSITIVE_KEYS_DENY, response: SENTRY_SENSITIVE_KEYS_DENY },
            httpBodies: [],
            urlQueryParams: SENTRY_SENSITIVE_KEYS_DENY,
            genAI: { inputs: false, outputs: false },
            databaseQueryData: false,
            queues: false,
            graphQL: { document: false, variables: false },
        },
        // Performance monitoring sample rate (adjust as needed)
        tracesSampleRate: 0.1,
        // Only send exceptions thrown by scripts of our own domain; a message has no stack to match
        allowUrls: [/drevo-info\.ru/],
    };
}
