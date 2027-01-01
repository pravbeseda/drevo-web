/** Present only while the premoderation feature is on. */
export interface UserReviewCountsDto {
    readonly sent: number;
    readonly received: number;
}

export interface UserProfileTotalsDto {
    readonly articleEdits: number;
    readonly articleEditsPending: number;
    readonly newsEdits: number;
    readonly newsEditsPending: number;
    readonly forumMessages: number;
    readonly reviews: UserReviewCountsDto | null;
}

export interface UserMonthActivityDto {
    /** `YYYY-MM`. */
    readonly month: string;
    readonly articles: number;
    readonly news: number;
    readonly forum: number;
}

/** `GET /api/v2/users/{login}` and `/api/v2/users/by-name/{name}`. */
export interface UserProfileDto {
    /** `users.id`, by which every other answer names the member. */
    readonly id: number;
    readonly login: string;
    readonly name: string | null;
    /** v1's rank: guest, non_act, readonly, user, moder or admin. */
    readonly role: string | null;
    /** ISO 8601 with Moscow's offset at that moment. */
    readonly registeredAt: string | null;
    /** City and country. */
    readonly country: string | null;
    readonly faith: string | null;
    readonly about: string | null;
    readonly totals: UserProfileTotalsDto;
    /** The last 24 months, the current one last. */
    readonly activity: readonly UserMonthActivityDto[];
}
