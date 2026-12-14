import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { UserMonthActivity } from '@drevo-web/shared';
import { TooltipDirective } from '@drevo-web/ui/tooltip';

const LOCALE = 'ru-RU';
const JANUARY = 0;
const FULL_HEIGHT_PERCENT = 100;
/** Columns an axis label spans; a January closer than this to the first month would overlap its label. */
const AXIS_LABEL_SPAN = 3;

interface ActivityColumn {
    readonly key: number;
    /** What the month holds, for the tooltip and the screen reader. */
    readonly label: string;
    /** Under the first month and every January, so the years can be told apart. */
    readonly axisLabel?: string;
    readonly heightPercent: number;
    readonly articles: number;
    readonly news: number;
    readonly forum: number;
}

function total(month: UserMonthActivity): number {
    return month.articles + month.news + month.forum;
}

function monthLabel(month: UserMonthActivity): string {
    const name = month.month.toLocaleDateString(LOCALE, { month: 'long' });
    return `${name} ${month.month.getFullYear()}: статьи ${month.articles}, новости ${month.news}, форум ${month.forum}`;
}

function axisLabel(month: Date): string {
    return `${month.toLocaleDateString(LOCALE, { month: 'short' }).replace('.', '')} ${month.getFullYear()}`;
}

@Component({
    selector: 'app-user-activity-chart',
    imports: [TooltipDirective],
    templateUrl: './user-activity-chart.component.html',
    styleUrl: './user-activity-chart.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserActivityChartComponent {
    /** Oldest first. */
    readonly activity = input.required<readonly UserMonthActivity[]>();

    protected readonly columns = computed<readonly ActivityColumn[]>(() => {
        const activity = this.activity();
        const busiest = Math.max(0, ...activity.map(total));
        if (busiest === 0) return [];

        const firstJanuary = activity.findIndex(month => month.month.getMonth() === JANUARY);
        const labelsFirst = firstJanuary === -1 || firstJanuary >= AXIS_LABEL_SPAN;

        return activity.map((month, index) => ({
            key: month.month.getTime(),
            label: monthLabel(month),
            axisLabel:
                (index === 0 && labelsFirst) || month.month.getMonth() === JANUARY ? axisLabel(month.month) : undefined,
            heightPercent: (total(month) / busiest) * FULL_HEIGHT_PERCENT,
            articles: month.articles,
            news: month.news,
            forum: month.forum,
        }));
    });
}
