import { UserActivityChartComponent } from '../user-activity-chart/user-activity-chart.component';
import { UserRecentEditsComponent } from '../user-recent-edits/user-recent-edits.component';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCalendarDate, USER_RANK_LABELS, UserProfile } from '@drevo-web/shared';
import { AvatarComponent } from '@drevo-web/ui/avatar';

const LOCALE = 'ru-RU';
const yearPlurals = new Intl.PluralRules(LOCALE);
const YEAR_FORMS: Readonly<Record<Intl.LDMLPluralRule, string>> = {
    zero: 'лет',
    one: 'год',
    two: 'года',
    few: 'года',
    many: 'лет',
    other: 'года',
};

function fullYearsBetween(from: Date, to: Date): number {
    const years = to.getFullYear() - from.getFullYear();
    const beforeAnniversary =
        to.getMonth() < from.getMonth() || (to.getMonth() === from.getMonth() && to.getDate() < from.getDate());
    return beforeAnniversary ? years - 1 : years;
}

function count(value: number): string {
    return value.toLocaleString(LOCALE);
}

interface ProfileStats {
    readonly articles: string;
    readonly articlesPending?: string;
    readonly news: string;
    readonly newsPending?: string;
    readonly forum: string;
    /** Sent and received; absent while premoderation is off. */
    readonly reviews?: string;
}

/** A user's profile: who they are on the left, what they did on the right; one column when narrow. */
@Component({
    selector: 'app-user-profile',
    imports: [AvatarComponent, RouterLink, UserActivityChartComponent, UserRecentEditsComponent],
    templateUrl: './user-profile.component.html',
    styleUrl: './user-profile.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserProfileComponent {
    readonly profile = input.required<UserProfile>();

    protected readonly rankLabel = computed(() => {
        const rank = this.profile().rank;
        return rank && USER_RANK_LABELS[rank];
    });

    /** «с 14 марта 2009 (17 лет)»; the years are left out in the first one. */
    protected readonly membership = computed(() => {
        const registeredAt = this.profile().registeredAt;
        if (!registeredAt) return undefined;
        const since = `с ${formatCalendarDate(registeredAt)}`;
        const years = fullYearsBetween(registeredAt, new Date());
        return years > 0 ? `${since} (${years} ${YEAR_FORMS[yearPlurals.select(years)]})` : since;
    });

    protected readonly stats = computed<ProfileStats>(() => {
        const { totals } = this.profile();
        return {
            articles: count(totals.articleEdits),
            articlesPending: totals.articleEditsPending ? count(totals.articleEditsPending) : undefined,
            news: count(totals.newsEdits),
            newsPending: totals.newsEditsPending ? count(totals.newsEditsPending) : undefined,
            forum: count(totals.forumMessages),
            reviews: totals.reviews && `${count(totals.reviews.sent)} / ${count(totals.reviews.received)}`,
        };
    });

    /** The address of the history names the author by login. */
    protected readonly authorQuery = computed(() => ({ author: this.profile().login }));
}
