import { Page } from '@playwright/test';

/** The methods of the requests the page sends from now on. */
export function watchSentMethods(page: Page): readonly string[] {
    const methods: string[] = [];
    page.on('request', request => methods.push(request.method()));
    return methods;
}
