import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type BannerTone = 'neutral' | 'warning';

@Component({
    selector: 'ui-banner',
    templateUrl: './banner.component.html',
    styleUrl: './banner.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.tone-warning]': "tone() === 'warning'",
    },
})
export class BannerComponent {
    readonly tone = input<BannerTone>('neutral');
}
