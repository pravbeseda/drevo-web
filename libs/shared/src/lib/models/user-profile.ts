/** v1's access level, which a profile shows; wider than the signed-in reader's `UserRole`. */
export type UserRank = 'guest' | 'non_act' | 'readonly' | 'user' | 'moder' | 'admin';

export const USER_RANK_LABELS: Readonly<Record<UserRank, string>> = {
    guest: 'гость',
    non_act: 'неактивированный',
    readonly: 'только чтение',
    user: 'пользователь',
    moder: 'модератор',
    admin: 'администратор',
};

export interface UserReviewCounts {
    readonly sent: number;
    readonly received: number;
}

export interface UserProfileTotals {
    readonly articleEdits: number;
    readonly articleEditsPending: number;
    readonly newsEdits: number;
    readonly newsEditsPending: number;
    readonly forumMessages: number;
    /** Absent while the premoderation feature is off. */
    readonly reviews?: UserReviewCounts;
}

export interface UserMonthActivity {
    /** The first day of the month, local time. */
    readonly month: Date;
    readonly articles: number;
    readonly news: number;
    readonly forum: number;
}

export interface UserProfile {
    readonly id: number;
    readonly login: string;
    readonly name: string;
    readonly rank?: UserRank;
    readonly registeredAt?: Date;
    /** City and country. */
    readonly country?: string;
    readonly faith?: string;
    readonly about?: string;
    readonly totals: UserProfileTotals;
    /** The last 24 months, oldest first. */
    readonly activity: readonly UserMonthActivity[];
}
