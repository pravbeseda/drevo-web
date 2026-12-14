import { UserProfileService } from '../../../../services/users/user-profile.service';
import { UserProfileModalData } from '../../../../shared/components/user-link/user-link.component';
import { closeOnNavigation } from '../../../../shared/helpers/close-on-navigation';
import { recoverResolveFailure, ResolveFailure, skipNotFoundToast } from '../../../../shared/helpers/resolve-failure';
import { UserProfileComponent } from '../user-profile/user-profile.component';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LoggerService } from '@drevo-web/core';
import { UserProfile } from '@drevo-web/shared';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { ScrollbarDirective } from '@drevo-web/ui/scrollbar';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { catchError } from 'rxjs';

const SPINNER_DIAMETER = 40;

/** The profile a user's name opens: the same profile as the user page, without its tabs. */
@Component({
    selector: 'app-user-profile-modal',
    imports: [IconButtonComponent, RouterLink, ScrollbarDirective, SpinnerComponent, UserProfileComponent],
    templateUrl: './user-profile-modal.component.html',
    styleUrl: './user-profile-modal.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserProfileModalComponent {
    private readonly modalData = inject<ModalData<UserProfileModalData>>(MODAL_DATA);
    private readonly logger = inject(LoggerService).withContext('UserProfileModalComponent');

    protected readonly name = this.modalData.data.name;
    protected readonly spinnerDiameter = SPINNER_DIAMETER;

    /** `undefined` while loading. */
    private readonly result = toSignal<UserProfile | ResolveFailure>(
        inject(UserProfileService)
            .getByName(this.name, skipNotFoundToast())
            .pipe(catchError(recoverResolveFailure(this.logger, `Failed to load the profile of ${this.name}`))),
    );

    protected readonly profile = computed(() => {
        const result = this.result();
        return typeof result === 'object' ? result : undefined;
    });
    protected readonly isLoading = computed(() => this.result() === undefined);
    protected readonly isNotFound = computed(() => this.result() === 'not-found');
    protected readonly hasError = computed(() => this.result() === 'load-error');
    /** Commands, not a URL string: the router encodes the login as one segment, whatever it holds. */
    protected readonly pageLink = computed(() => {
        const login = this.profile()?.login;
        return login === undefined ? undefined : ['/users', login];
    });

    constructor() {
        closeOnNavigation(() => this.close());
    }

    close(): void {
        this.modalData.close();
    }
}
