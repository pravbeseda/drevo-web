import { User, UserMonthActivityDto, UserProfileDto } from '@drevo-web/shared';

export const mockUsers = {
    authenticated: {
        id: 1,
        login: 'testuser',
        name: 'Test User',
        email: 'testuser@example.com',
        role: 'user',
        permissions: {
            canEdit: true,
            canModerate: false,
            canAdmin: false,
        },
        isReviewer: false,
    } satisfies User,

    reviewer: {
        id: 4,
        login: 'reviewer',
        name: 'Reviewer User',
        email: 'reviewer@example.com',
        role: 'user',
        permissions: {
            canEdit: true,
            canModerate: false,
            canAdmin: false,
        },
        isReviewer: true,
    } satisfies User,

    moderator: {
        id: 2,
        login: 'moderator',
        name: 'Moderator User',
        email: 'moderator@example.com',
        role: 'moder',
        permissions: {
            canEdit: true,
            canModerate: true,
            canAdmin: false,
        },
        isReviewer: false,
    } satisfies User,

    admin: {
        id: 3,
        login: 'admin',
        name: 'Admin User',
        email: 'admin@example.com',
        role: 'admin',
        permissions: {
            canEdit: true,
            canModerate: true,
            canAdmin: true,
        },
        isReviewer: false,
    } satisfies User,
};

/** The months 2025-01 … 2026-12, the last 24 as the API answers them, with some activity in every third. */
function createActivity(): UserMonthActivityDto[] {
    const MONTHS = 24;
    const ACTIVE_EVERY = 3;
    return Array.from({ length: MONTHS }, (_, index) => {
        const year = 2025 + Math.floor(index / 12);
        const month = String((index % 12) + 1).padStart(2, '0');
        const active = index % ACTIVE_EVERY === 0;
        return {
            month: `${year}-${month}`,
            articles: active ? index + 1 : 0,
            news: active ? 1 : 0,
            forum: active ? 2 : 0,
        };
    });
}

/** Create a UserProfileDto, as `/api/v2/users/{login}` and `/api/v2/users/by-name/{name}` answer */
export function createUserProfileDto(overrides: Partial<UserProfileDto> = {}): UserProfileDto {
    return {
        id: 501,
        login: 'nikolaya',
        name: 'Николай А.',
        role: 'moder',
        registeredAt: '2009-03-14T10:00:00+03:00',
        country: 'Москва, Россия',
        faith: 'православие',
        about: 'Правлю статьи о святых',
        totals: {
            articleEdits: 1284,
            articleEditsPending: 12,
            newsEdits: 37,
            newsEditsPending: 0,
            forumMessages: 912,
            reviews: { sent: 15, received: 8 },
        },
        activity: createActivity(),
        ...overrides,
    };
}
