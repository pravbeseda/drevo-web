import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { pendingLabel, pendingTexts } from '../../../../shared/helpers/pending-changes';
import { PendingGroup } from '../../services/pictures-history.service';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent } from '@drevo-web/ui/icon';
import { LineClampComponent } from '@drevo-web/ui/line-clamp';

@Component({
    selector: 'app-picture-pending-card',
    imports: [IconComponent, LineClampComponent, UserLinkComponent],
    templateUrl: './picture-pending-card.component.html',
    styleUrl: './picture-pending-card.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PicturePendingCardComponent {
    readonly group = input.required<PendingGroup>();
    protected readonly requests = computed(() =>
        this.group().items.map(pending => ({
            pending,
            label: pendingLabel(pending),
            // A new title is read on the picture's page, beside the current one.
            texts: pendingTexts(pending).filter(({ key }) => key !== 'new-title'),
        })),
    );

    readonly pictureClick = output<number>();

    emitPictureClick(): void {
        this.pictureClick.emit(this.group().picture.id);
    }
}
