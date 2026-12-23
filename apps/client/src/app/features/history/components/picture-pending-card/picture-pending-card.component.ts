import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { pendingLabel, pendingTexts } from '../../../../shared/helpers/pending-changes';
import { PendingGroup } from '../../services/pictures-history.service';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent } from '@drevo-web/ui/icon';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { LineClampComponent } from '@drevo-web/ui/line-clamp';

const MISSING_PICTURE_TITLE = 'Иллюстрация удалена';

@Component({
    selector: 'app-picture-pending-card',
    imports: [IconButtonComponent, IconComponent, LineClampComponent, UserLinkComponent],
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
    readonly deletePending = output<number>();

    /** A deleted picture has no page to open, so the card stops being a button. */
    protected readonly isNavigable = computed(() => !this.group().isPictureDeleted);
    protected readonly title = computed(() => this.group().currentTitle ?? MISSING_PICTURE_TITLE);
    protected readonly ariaLabel = computed(() =>
        this.isNavigable() ? `Перейти к иллюстрации: ${this.title()}` : undefined,
    );

    emitPictureClick(): void {
        if (!this.isNavigable()) return;
        this.pictureClick.emit(this.group().pictureId);
    }

    /**
     * Space scrolls the page, so a card acting as a button swallows it. A card
     * that navigates nowhere must not: the event may come from the delete
     * button inside it, and a canceled keydown never activates a native button.
     */
    onSpaceKeydown(event: Event): void {
        if (!this.isNavigable()) return;
        this.emitPictureClick();
        event.preventDefault();
    }

    emitDeletePending(pendingId: number): void {
        this.deletePending.emit(pendingId);
    }
}
