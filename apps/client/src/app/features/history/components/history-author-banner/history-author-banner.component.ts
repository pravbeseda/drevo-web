import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BannerComponent } from '@drevo-web/ui/banner';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';

/** Says the history lists one author's versions, and lets the reader list everyone's again. */
@Component({
    selector: 'app-history-author-banner',
    imports: [BannerComponent, IconButtonComponent],
    templateUrl: './history-author-banner.component.html',
    styleUrl: './history-author-banner.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryAuthorBannerComponent {
    readonly name = input.required<string>();
    readonly cleared = output();
}
