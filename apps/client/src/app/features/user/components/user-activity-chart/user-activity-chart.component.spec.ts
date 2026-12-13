import { UserActivityChartComponent } from './user-activity-chart.component';
import { UserMonthActivity } from '@drevo-web/shared';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

function month(year: number, monthIndex: number, articles: number, news: number, forum: number): UserMonthActivity {
    return { month: new Date(year, monthIndex, 1), articles, news, forum };
}

describe('UserActivityChartComponent', () => {
    let spectator: Spectator<UserActivityChartComponent>;

    const createComponent = createComponentFactory({
        component: UserActivityChartComponent,
        detectChanges: false,
    });

    function render(activity: readonly UserMonthActivity[]): void {
        spectator = createComponent();
        spectator.setInput('activity', activity);
        spectator.detectChanges();
    }

    const bars = (): HTMLElement[] => spectator.queryAll<HTMLElement>('[data-testid="activity-bar"]');
    const months = (): HTMLElement[] => spectator.queryAll<HTMLElement>('[data-testid="activity-month"]');
    const axisLabels = (): string[] =>
        spectator.queryAll('[data-testid="activity-axis-label"]').map(label => label.textContent.trim());

    it('should draw a column for every month', () => {
        render([month(2026, 9, 1, 0, 0), month(2026, 10, 0, 0, 2), month(2026, 11, 3, 0, 0)]);

        expect(months()).toHaveLength(3);
    });

    it('should name each month and what it holds, for the tooltip and the screen reader', () => {
        render([month(2026, 10, 4, 1, 7)]);

        expect(months()[0]).toHaveAttribute('aria-label', 'ноябрь 2026: статьи 4, новости 1, форум 7');
    });

    it('should give the busiest month the full height and the others their share of it', () => {
        render([month(2026, 9, 2, 0, 0), month(2026, 10, 4, 2, 2), month(2026, 11, 0, 0, 0)]);

        expect(bars().map(bar => bar.style.height)).toEqual(['25%', '100%', '0%']);
    });

    it('should split a column between articles, news and forum by their counts', () => {
        render([month(2026, 11, 3, 1, 2)]);

        const segments = spectator
            .queryAll<HTMLElement>('[data-testid="activity-segment"]')
            .map(segment => segment.style.flexGrow);
        expect(segments).toEqual(['3', '1', '2']);
    });

    it('should label the first month and every January', () => {
        render([
            month(2025, 9, 1, 0, 0),
            month(2025, 10, 1, 0, 0),
            month(2025, 11, 1, 0, 0),
            month(2026, 0, 1, 0, 0),
            month(2026, 1, 1, 0, 0),
        ]);

        expect(axisLabels()).toEqual(['окт 2025', 'янв 2026']);
    });

    it('should leave the first month unlabelled when a January follows too close for both labels', () => {
        render([month(2024, 11, 1, 0, 0), month(2025, 0, 1, 0, 0), month(2025, 1, 1, 0, 0), month(2026, 0, 1, 0, 0)]);

        expect(axisLabels()).toEqual(['янв 2025', 'янв 2026']);
    });

    it('should say so instead of drawing empty columns when nothing was done', () => {
        render([month(2026, 10, 0, 0, 0), month(2026, 11, 0, 0, 0)]);

        expect(months()).toHaveLength(0);
        expect(spectator.query('[data-testid="activity-empty"]')).toHaveText(
            'За последние два года активности не было',
        );
    });

    it('should say so when there are no months at all', () => {
        render([]);

        expect(spectator.query('[data-testid="activity-empty"]')).toExist();
    });

    it('should not show the empty note beside a chart', () => {
        render([month(2026, 11, 1, 0, 0)]);

        expect(spectator.query('[data-testid="activity-empty"]')).not.toExist();
    });
});
