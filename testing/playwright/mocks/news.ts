import { createArticleVersionDto } from './articles';
import { ArticleVersionDto, NewsListResponseDto, NewsSummaryDto, PageSectionDto } from '@drevo-web/shared';

const NEWS_LIST_PAGE_SIZE = 25;

export const mockNewsSections: readonly PageSectionDto[] = [
    { id: 1, name: 'Церковь' },
    { id: 2, name: 'Общество' },
];

/** A news item as GET /api/news/show returns it: the article payload plus the news fields. */
export function createNewsVersionDto(overrides: Partial<ArticleVersionDto> = {}, index = 1): ArticleVersionDto {
    return createArticleVersionDto(
        {
            title: `Новость ${index}`,
            content: `<p>Текст новости ${index}</p>`,
            newsDate: '2025-01-15',
            topics: [1],
            ...overrides,
        },
        index,
    );
}

/** One news item of a list (GET /api/v2/news). */
export function createNewsSummaryDto(overrides: Partial<NewsSummaryDto> = {}, index = 1): NewsSummaryDto {
    return {
        id: index,
        title: `Новость ${index}`,
        publishedOn: '2025-01-15',
        section: mockNewsSections[0],
        ...overrides,
    };
}

export function createNewsListResponse(
    items: readonly NewsSummaryDto[],
    overrides: Partial<Omit<NewsListResponseDto, 'items'>> = {},
): NewsListResponseDto {
    const total = overrides.total ?? items.length;
    return {
        items,
        total,
        page: 1,
        pageSize: NEWS_LIST_PAGE_SIZE,
        totalPages: Math.max(1, Math.ceil(total / NEWS_LIST_PAGE_SIZE)),
        ...overrides,
    };
}
