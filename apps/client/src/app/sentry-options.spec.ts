import { sentryOptions } from './sentry-options';

describe('sentryOptions', () => {
    it.each([
        ['app.drevo-info.ru', 'production'],
        ['drevo-info.ru', 'production'],
        ['beta.drevo-info.ru', 'beta'],
        ['staging.drevo-info.ru', 'staging.drevo-info.ru'],
        ['localhost', 'localhost'],
    ])('should report %s as the %s environment', (hostname, environment) => {
        expect(sentryOptions(hostname).environment).toBe(environment);
    });

    it('should leave the stack trace out of messages, so Sentry titles and groups them by their text', () => {
        expect(sentryOptions('app.drevo-info.ru').attachStacktrace).toBe(false);
    });
});
