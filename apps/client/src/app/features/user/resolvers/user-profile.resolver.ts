import { UserProfileService } from '../../../services/users/user-profile.service';
import { recoverResolveFailure, ResolveFailure, skipNotFoundToast } from '../../../shared/helpers/resolve-failure';
import { readRouteParam } from '../../../shared/helpers/route-params';
import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, ResolveFn } from '@angular/router';
import { Logger, LoggerService } from '@drevo-web/core';
import { UserProfile } from '@drevo-web/shared';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** `title` is what PageTitleStrategy reads for the page heading. */
export interface UserProfilePageData {
    readonly title: string;
    readonly profile: UserProfile;
}

export type UserProfileResolveResult = UserProfilePageData | ResolveFailure;

/**
 * Pure function for resolving a user's profile from the route's login.
 * Extracted for testability without injection context.
 */
export function resolveUserProfile(
    service: UserProfileService,
    logger: Logger,
    route: ActivatedRouteSnapshot,
): Observable<UserProfileResolveResult> {
    const login = readRouteParam(route, 'login');
    if (login === undefined) {
        return of('not-found' as const);
    }

    return service.getByLogin(login, skipNotFoundToast()).pipe(
        map(profile => ({ title: profile.name, profile })),
        catchError(recoverResolveFailure(logger, `Failed to load the profile of ${login}`)),
    );
}

export const userProfileResolver: ResolveFn<UserProfileResolveResult> = route =>
    resolveUserProfile(inject(UserProfileService), inject(LoggerService).withContext('UserProfileResolver'), route);
