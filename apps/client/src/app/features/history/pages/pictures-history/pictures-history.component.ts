import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PicturePendingCardComponent } from '../../components/picture-pending-card/picture-pending-card.component';
import { PicturesHistoryService, trackByFn } from '../../services/pictures-history.service';
import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormatTimePipe } from '@drevo-web/ui/format-time';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { VirtualScrollerComponent, VirtualScrollerItemDirective } from '@drevo-web/ui/virtual-scroller';

@Component({
    selector: 'app-pictures-history',
    imports: [
        PicturePendingCardComponent,
        SpinnerComponent,
        VirtualScrollerComponent,
        VirtualScrollerItemDirective,
        FormatTimePipe,
        UserLinkComponent,
    ],
    templateUrl: './pictures-history.component.html',
    styleUrl: './pictures-history.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [PicturesHistoryService],
})
export class PicturesHistoryComponent implements OnInit {
    protected readonly service = inject(PicturesHistoryService);
    protected readonly trackByFn = trackByFn;
    private readonly router = inject(Router);

    ngOnInit(): void {
        this.service.init();
    }

    onPictureClick(pictureId: number): void {
        void this.router.navigate(['/pictures', pictureId]);
    }

    onDeletePending(pendingId: number): void {
        this.service.removePending(pendingId);
    }
}
