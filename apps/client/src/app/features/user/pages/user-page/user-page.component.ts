import { ErrorComponent } from '../../../../shared/components/error/error.component';
import { UserProfileComponent } from '../../components/user-profile/user-profile.component';
import { userPageUrl } from '../../helpers/user-page-url';
import { UserProfilePageData, UserProfileResolveResult } from '../../resolvers/user-profile.resolver';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TabGroup, TabsGroupComponent } from '@drevo-web/ui/tabs-group';
import { map } from 'rxjs';

/** A user's page. Only the profile tab exists yet; the old site's other tabs come later. */
@Component({
    selector: 'app-user-page',
    imports: [ErrorComponent, TabsGroupComponent, UserProfileComponent],
    templateUrl: './user-page.component.html',
    styleUrl: './user-page.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserPageComponent {
    private readonly result = toSignal(
        inject(ActivatedRoute).data.pipe(map(data => data['profile'] as UserProfileResolveResult)),
    );

    protected readonly page = computed((): UserProfilePageData | undefined => {
        const result = this.result();
        return typeof result === 'object' ? result : undefined;
    });

    protected readonly isNotFound = computed(() => this.result() === 'not-found');
    protected readonly hasError = computed(() => this.result() === 'load-error');

    protected readonly tabGroups = computed((): TabGroup[] => {
        const login = this.page()?.profile.login;
        if (login === undefined) return [];
        return [
            {
                items: [
                    {
                        label: 'Профиль',
                        route: userPageUrl(login),
                        icon: 'person',
                        exactRouteMatch: true,
                        testId: 'tab-profile',
                    },
                ],
            },
        ];
    });
}
