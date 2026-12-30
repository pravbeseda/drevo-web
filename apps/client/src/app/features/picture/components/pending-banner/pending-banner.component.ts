import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { pendingLabel, pendingTexts } from '../../../../shared/helpers/pending-changes';
import { PendingAction } from '../../models/pending.model';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PicturePending } from '@drevo-web/shared';
import { BannerComponent } from '@drevo-web/ui/banner';
import { ButtonComponent } from '@drevo-web/ui/button';
import { IconComponent } from '@drevo-web/ui/icon';

@Component({
    selector: 'app-pending-banner',
    imports: [BannerComponent, ButtonComponent, IconComponent, UserLinkComponent],
    templateUrl: './pending-banner.component.html',
    styleUrl: './pending-banner.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingBannerComponent {
    readonly pending = input.required<PicturePending>();
    readonly currentUserId = input.required<number | undefined>();
    readonly canModerate = input.required<boolean>();
    readonly isBusy = input(false);
    readonly action = output<{ readonly pending: PicturePending; readonly action: PendingAction }>();
    readonly imageClick = output<PicturePending>();

    readonly isOwn = computed(() => this.pending().requester.id === this.currentUserId());
    readonly pendingLabel = computed(() => pendingLabel(this.pending()));
    protected readonly texts = computed(() => pendingTexts(this.pending()));
    readonly hasNewImage = computed(() => this.pending().imageUrl !== undefined);

    emitAction(action: PendingAction): void {
        this.action.emit({ pending: this.pending(), action });
    }

    emitImageClick(): void {
        this.imageClick.emit(this.pending());
    }
}
