import { userPageUrl } from './user-page-url';

describe('userPageUrl', () => {
    it('addresses a user page by login', () => {
        expect(userPageUrl('nikolaya')).toBe('/users/nikolaya');
    });

    it('keeps a login with a slash or a space in one path segment', () => {
        expect(userPageUrl('a/b c')).toBe('/users/a%2Fb%20c');
    });
});
