import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { ModalService } from '@drevo-web/ui/modal';

/** Wide enough for the profile's two columns; `ModalService` caps it at the viewport. */
const PROFILE_MODAL_WIDTH = '900px';

/** What the profile modal is opened with; the modal owns everything else. */
export interface UserProfileModalData {
    readonly name: string;
}

/**
 * A user's display name that opens their profile in a modal. The modal lives in
 * the user feature and loads on the first open; a dynamic import through
 * `ModalService` is the one way `shared/` may reach a feature.
 */
@Component({
    selector: 'app-user-link',
    templateUrl: './user-link.component.html',
    styleUrl: './user-link.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserLinkComponent {
    private readonly modalService = inject(ModalService);
    private readonly logger = inject(LoggerService).withContext('UserLinkComponent');

    readonly name = input.required<string>();

    /** The name often sits inside a clickable row: the row must not act on the same click. */
    protected open(event: Event): void {
        event.stopPropagation();
        const name = this.name();
        this.logger.info('Open user profile', { name });
        this.modalService.open<UserProfileModalData>(
            () =>
                import('../../../features/user/components/user-profile-modal/user-profile-modal.component').then(
                    m => m.UserProfileModalComponent,
                ),
            { data: { name }, width: PROFILE_MODAL_WIDTH },
        );
    }
}
