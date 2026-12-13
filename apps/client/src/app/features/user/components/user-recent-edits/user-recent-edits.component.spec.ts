import { UserRecentEditsComponent } from './user-recent-edits.component';
import { ArticleService } from '../../../../services/articles/article.service';
import { provideRouter } from '@angular/router';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ApprovalStatus, ArticleHistoryItem, ArticleHistoryResponse, PageKind } from '@drevo-web/shared';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Observable, of, throwError } from 'rxjs';

function historyItem(overrides: Partial<ArticleHistoryItem>): ArticleHistoryItem {
    return {
        versionId: 1,
        articleId: 10,
        title: 'Статья',
        author: 'Николай А.',
        date: new Date(2026, 11, 1),
        approved: ApprovalStatus.Approved,
        isNew: false,
        info: '',
        comment: '',
        ...overrides,
    };
}

function page(items: readonly ArticleHistoryItem[]): ArticleHistoryResponse {
    return { items, total: items.length, page: 1, pageSize: 5, totalPages: 1 };
}

describe('UserRecentEditsComponent', () => {
    let spectator: Spectator<UserRecentEditsComponent>;
    let history: Record<PageKind, Observable<ArticleHistoryResponse>>;

    const createComponent = createComponentFactory({
        component: UserRecentEditsComponent,
        providers: [
            provideRouter([]),
            mockLoggerProvider(),
            mockProvider(ArticleService, {
                getArticlesHistory: jest.fn((_params: unknown, kind: PageKind) => history[kind]),
            }),
        ],
        detectChanges: false,
    });

    function render(): void {
        spectator = createComponent();
        spectator.setInput('login', 'nikolaya');
        spectator.detectChanges();
    }

    const titles = (): string[] =>
        spectator.queryAll('[data-testid="recent-edit-title"]').map(title => title.textContent.trim());

    beforeEach(() => {
        history = { articles: of(page([])), news: of(page([])) };
    });

    it('should ask for the latest edits of both kinds by the login', () => {
        render();

        const articleService = spectator.inject(ArticleService);
        expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ author: 'nikolaya', pageSize: 5 }, 'articles');
        expect(articleService.getArticlesHistory).toHaveBeenCalledWith({ author: 'nikolaya', pageSize: 5 }, 'news');
    });

    it('should list the five newest edits of both kinds, newest first', () => {
        history = {
            articles: of(
                page([
                    historyItem({ versionId: 1, title: 'А1', date: new Date(2026, 11, 10) }),
                    historyItem({ versionId: 2, title: 'А2', date: new Date(2026, 11, 6) }),
                    historyItem({ versionId: 3, title: 'А3', date: new Date(2026, 11, 4) }),
                    historyItem({ versionId: 4, title: 'А4', date: new Date(2026, 11, 2) }),
                ]),
            ),
            news: of(
                page([
                    historyItem({ versionId: 5, title: 'Н1', date: new Date(2026, 11, 8) }),
                    historyItem({ versionId: 6, title: 'Н2', date: new Date(2026, 11, 1) }),
                ]),
            ),
        };

        render();

        expect(titles()).toEqual(['А1', 'Н1', 'А2', 'А3', 'А4']);
    });

    it('should name the kind of each edit', () => {
        history = {
            articles: of(page([historyItem({ date: new Date(2026, 11, 2) })])),
            news: of(page([historyItem({ versionId: 2, date: new Date(2026, 11, 1) })])),
        };

        render();

        const kinds = spectator.queryAll('[data-testid="recent-edit-kind"]').map(kind => kind.textContent.trim());
        expect(kinds).toEqual(['статья', 'новость']);
    });

    it('should link an edit to its diff, and a first version to the version itself', () => {
        history = {
            articles: of(
                page([
                    historyItem({ versionId: 7, articleId: 70, date: new Date(2026, 11, 2) }),
                    historyItem({ versionId: 8, articleId: 80, isNew: true, date: new Date(2026, 11, 1) }),
                ]),
            ),
            news: of(page([])),
        };

        render();

        const links = spectator.queryAll('[data-testid="recent-edit-title"]').map(link => link.getAttribute('href'));
        expect(links).toEqual(['/history/articles/diff/7', '/articles/80/version/8']);
    });

    it('should say so when there are no edits', () => {
        render();

        expect(spectator.query('[data-testid="recent-edits-empty"]')).toHaveText('Правок пока нет');
        expect(spectator.query('[data-testid="recent-edits-all"]')).not.toExist();
    });

    it('should say so when the edits fail to load', () => {
        history = { articles: throwError(() => new Error('boom')), news: of(page([])) };

        render();

        expect(spectator.query('[data-testid="recent-edits-error"]')).toHaveText('Не удалось загрузить правки');
        expect(titles()).toEqual([]);
    });

    it('should link to every edit of the user', () => {
        history = { articles: of(page([historyItem({})])), news: of(page([])) };

        render();

        expect(spectator.query('[data-testid="recent-edits-all"]')).toHaveAttribute(
            'href',
            '/history/articles?author=nikolaya',
        );
    });
});
