import { UserProfileComponent } from './user-profile.component';
import { ArticleService } from '../../../../services/articles/article.service';
import { provideRouter } from '@angular/router';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { UserProfile } from '@drevo-web/shared';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { EMPTY } from 'rxjs';

const profile: UserProfile = {
    id: 501,
    login: 'nikolaya',
    name: 'Николай А.',
    rank: 'moder',
    registeredAt: new Date(2009, 2, 14, 10),
    country: 'Москва, Россия',
    faith: 'православие',
    about: 'Правлю статьи о святых',
    totals: {
        articleEdits: 1284,
        articleEditsPending: 12,
        newsEdits: 37,
        newsEditsPending: 0,
        forumMessages: 912,
        reviews: { sent: 15, received: 8 },
    },
    activity: [{ month: new Date(2026, 11, 1), articles: 2, news: 0, forum: 3 }],
};

describe('UserProfileComponent', () => {
    let spectator: Spectator<UserProfileComponent>;

    const createComponent = createComponentFactory({
        component: UserProfileComponent,
        // The recent edits load on their own; their spec covers them.
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockProvider(ArticleService, { getArticlesHistory: () => EMPTY }),
        ],
        detectChanges: false,
    });

    function render(value: UserProfile = profile): void {
        spectator = createComponent();
        spectator.setInput('profile', value);
        spectator.detectChanges();
    }

    const text = (testId: string): string | undefined =>
        spectator.query(`[data-testid="${testId}"]`)?.textContent.replace(/\s+/g, ' ').trim();

    beforeEach(() => {
        jest.useFakeTimers().setSystemTime(new Date(2026, 11, 13));
    });

    afterEach(() => jest.useRealTimers());

    describe('the person', () => {
        it('should show the name and the rank', () => {
            render();

            expect(text('profile-name')).toBe('Николай А.');
            expect(text('profile-rank')).toBe('модератор');
        });

        it('should leave the rank out when it is unknown', () => {
            render({ ...profile, rank: undefined });

            expect(spectator.query('[data-testid="profile-rank"]')).not.toExist();
        });

        it('should say since when the user is on the project, and how long that is', () => {
            render();

            expect(text('profile-registered')).toBe('с 14 марта 2009 (17 лет)');
        });

        it('should count the years in Russian', () => {
            render({ ...profile, registeredAt: new Date(2025, 10, 1) });
            expect(text('profile-registered')).toBe('с 1 ноября 2025 (1 год)');

            render({ ...profile, registeredAt: new Date(2023, 10, 1) });
            expect(text('profile-registered')).toBe('с 1 ноября 2023 (3 года)');
        });

        it('should not count the years of a user who joined this year', () => {
            render({ ...profile, registeredAt: new Date(2026, 5, 1) });

            expect(text('profile-registered')).toBe('с 1 июня 2026');
        });

        it('should show the city, the faith and the note about themselves', () => {
            render();

            expect(text('profile-country')).toBe('Москва, Россия');
            expect(text('profile-faith')).toBe('православие');
            expect(text('profile-about')).toBe('Правлю статьи о святых');
        });

        it('should leave out what the user did not fill in', () => {
            render({ ...profile, registeredAt: undefined, country: undefined, faith: undefined, about: undefined });

            for (const testId of ['profile-registered', 'profile-country', 'profile-faith', 'profile-about']) {
                expect(spectator.query(`[data-testid="${testId}"]`)).not.toExist();
            }
        });
    });

    describe('the totals', () => {
        it('should count the article edits and link to them in the history', () => {
            render();

            const tile = spectator.query('[data-testid="tile-articles"]');
            expect(tile).toHaveAttribute('href', '/history/articles?author=nikolaya');
            expect(text('tile-articles-count')).toBe('1 284');
            expect(text('tile-articles-pending')).toBe('12 на проверке');
        });

        it('should count the news edits, link to them and say nothing of an empty review queue', () => {
            render();

            expect(spectator.query('[data-testid="tile-news"]')).toHaveAttribute(
                'href',
                '/history/news?author=nikolaya',
            );
            expect(text('tile-news-count')).toBe('37');
            expect(spectator.query('[data-testid="tile-news-pending"]')).not.toExist();
        });

        it('should count the forum messages', () => {
            render();

            expect(text('tile-forum-count')).toBe('912');
        });

        it('should show the reviews sent and received', () => {
            render();

            expect(text('tile-reviews-count')).toBe('15 / 8');
        });

        it('should leave the reviews out while premoderation is off', () => {
            render({ ...profile, totals: { ...profile.totals, reviews: undefined } });

            expect(spectator.query('[data-testid="tile-reviews"]')).not.toExist();
        });
    });

    it('should show the activity chart and the recent edits', () => {
        render();

        expect(spectator.query('app-user-activity-chart')).toExist();
        expect(spectator.query('app-user-recent-edits')).toExist();
    });
});
