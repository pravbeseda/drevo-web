import { UserProfileService } from '../../../../services/users/user-profile.service';
import { HttpContext } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { LoggerService, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { BannerComponent } from '@drevo-web/ui/banner';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

/** Says the history lists one author's versions, and lets the reader list everyone's again. */
@Component({
    selector: 'app-history-author-banner',
    imports: [BannerComponent, IconButtonComponent],
    templateUrl: './history-author-banner.component.html',
    styleUrl: './history-author-banner.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryAuthorBannerComponent {
    private readonly userProfileService = inject(UserProfileService);
    private readonly logger = inject(LoggerService).withContext('HistoryAuthorBannerComponent');

    /** The address carries the login; the banner looks the name up. */
    readonly login = input.required<string>();
    readonly cleared = output();

    /** The login stands in for the name until it arrives, and if it never does: the list is right either way. */
    private readonly fetchedName = toSignal(
        toObservable(this.login).pipe(
            switchMap(login =>
                this.userProfileService.getByLogin(login, new HttpContext().set(SKIP_ERROR_NOTIFICATION, true)).pipe(
                    map((profile): string | undefined => profile.name),
                    catchError((error: unknown) => {
                        this.logger.warn('Failed to look up the author name', { login, error });
                        return of(undefined);
                    }),
                    startWith(undefined),
                ),
            ),
        ),
    );

    protected readonly name = computed(() => this.fetchedName() ?? this.login());
}
