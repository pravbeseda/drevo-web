import { versionUrl } from '../../helpers/page-kind';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageKind, VersionForDiff } from '@drevo-web/shared';
import { FormatDatePipe } from '@drevo-web/ui/format-date';
import { StatusIconComponent } from '@drevo-web/ui/status-icon';

type PairedVersion = Pick<VersionForDiff, 'articleId' | 'versionId' | 'date' | 'approved'>;

/** The two versions a diff compares, «previous → current», each linked to its page; a first version stands alone. */
@Component({
    selector: 'app-version-pair',
    imports: [FormatDatePipe, RouterLink, StatusIconComponent],
    templateUrl: './version-pair.component.html',
    styleUrl: './version-pair.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VersionPairComponent {
    readonly current = input.required<PairedVersion>();
    readonly previous = input<PairedVersion>();
    readonly kind = input<PageKind>('articles');
    /** For a modal: a link followed in the same tab would change the page under it and leave it open. */
    readonly newTab = input<boolean>(false);

    readonly versions = computed(() =>
        [this.previous(), this.current()]
            .filter(version => version !== undefined)
            .map(version => ({ version, link: versionUrl(this.kind(), version.articleId, version.versionId) })),
    );
    readonly target = computed(() => (this.newTab() ? '_blank' : undefined));
}
