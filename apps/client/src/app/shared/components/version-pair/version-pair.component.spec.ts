import { VersionPairComponent } from './version-pair.component';
import { provideRouter } from '@angular/router';
import { ApprovalStatus } from '@drevo-web/shared';
import { StatusIconComponent } from '@drevo-web/ui/status-icon';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const previous = {
    articleId: 1,
    versionId: 199,
    date: new Date('2019-03-15T22:44:00'),
    approved: ApprovalStatus.Approved,
};
const current = {
    articleId: 1,
    versionId: 200,
    date: new Date('2026-12-08T05:09:00'),
    approved: ApprovalStatus.Pending,
};

describe('VersionPairComponent', () => {
    let spectator: Spectator<VersionPairComponent>;

    const createComponent = createComponentFactory({
        component: VersionPairComponent,
        providers: [provideRouter([])],
    });

    const links = (): HTMLAnchorElement[] => spectator.queryAll<HTMLAnchorElement>('[data-testid="version-pair-link"]');
    const arrows = (): Element[] => spectator.queryAll('[data-testid="version-pair-arrow"]');

    it('should link the previous version, then the current one, to their pages', () => {
        spectator = createComponent({ props: { previous, current } });

        expect(links().map(link => link.pathname)).toEqual(['/articles/1/version/199', '/articles/1/version/200']);
        expect(arrows()).toHaveLength(1);
    });

    it('should show the date and the status of each version', () => {
        spectator = createComponent({ props: { previous, current } });

        expect(links().map(link => link.textContent?.trim())).toEqual([
            '15 марта 2019, 22:44',
            '8 декабря 2026, 05:09',
        ]);
        expect(spectator.queryAll(StatusIconComponent).map(icon => icon.status())).toEqual([
            ApprovalStatus.Approved,
            ApprovalStatus.Pending,
        ]);
    });

    it('should show a first version alone, with no arrow', () => {
        spectator = createComponent({ props: { current } });

        expect(links().map(link => link.pathname)).toEqual(['/articles/1/version/200']);
        expect(arrows()).toHaveLength(0);
    });

    it('should link news versions to the news page', () => {
        spectator = createComponent({ props: { previous, current, kind: 'news' } });

        expect(links().map(link => link.pathname)).toEqual(['/news/1/version/199', '/news/1/version/200']);
    });

    it('should open a version in the same tab by default', () => {
        spectator = createComponent({ props: { previous, current } });

        expect(links().map(link => link.hasAttribute('target'))).toEqual([false, false]);
    });

    it('should open a version in a new tab when asked', () => {
        spectator = createComponent({ props: { previous, current, newTab: true } });

        expect(links().map(link => link.target)).toEqual(['_blank', '_blank']);
    });
});
