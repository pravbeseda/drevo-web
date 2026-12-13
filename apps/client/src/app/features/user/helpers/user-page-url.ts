/** The address of a user's page, as `/users/:login` routes it. */
export function userPageUrl(login: string): string {
    return `/users/${encodeURIComponent(login)}`;
}
