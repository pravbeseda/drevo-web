import { UserProfileApiService } from './user-profile-api.service';
import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
    USER_RANK_LABELS,
    UserMonthActivity,
    UserMonthActivityDto,
    UserProfile,
    UserProfileDto,
    UserRank,
} from '@drevo-web/shared';
import { Observable, map } from 'rxjs';

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

function text(value: string | null): string | undefined {
    return value?.trim() || undefined;
}

function isUserRank(value: string | null): value is UserRank {
    return typeof value === 'string' && Object.hasOwn(USER_RANK_LABELS, value);
}

function date(value: string | null): Date | undefined {
    if (typeof value !== 'string') return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function monthActivity(dto: UserMonthActivityDto): UserMonthActivity | undefined {
    const match = MONTH_PATTERN.exec(dto.month);
    if (!match) return undefined;
    const [, year, month] = match;
    return {
        month: new Date(Number(year), Number(month) - 1, 1),
        articles: dto.articles,
        news: dto.news,
        forum: dto.forum,
    };
}

function mapProfile(dto: UserProfileDto): UserProfile {
    const { reviews, ...totals } = dto.totals;
    return {
        id: dto.id,
        login: dto.login,
        name: text(dto.name) ?? dto.login,
        rank: isUserRank(dto.role) ? dto.role : undefined,
        registeredAt: date(dto.registeredAt),
        country: text(dto.country),
        faith: text(dto.faith),
        about: text(dto.about),
        totals: reviews ? { ...totals, reviews } : totals,
        activity: dto.activity.map(monthActivity).filter(month => month !== undefined),
    };
}

/** A user's profile and activity, for the profile page and the profile modal. */
@Injectable({
    providedIn: 'root',
})
export class UserProfileService {
    private readonly api = inject(UserProfileApiService);

    getByLogin(login: string, context?: HttpContext): Observable<UserProfile> {
        return this.api.getProfile(login, context).pipe(map(mapProfile));
    }

    getByName(name: string, context?: HttpContext): Observable<UserProfile> {
        return this.api.getProfileByName(name, context).pipe(map(mapProfile));
    }
}
