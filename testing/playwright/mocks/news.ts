import { createPageVersionDto, PageVersionOptions } from './articles';
import { NewsListResponseDto, NewsSummaryDto, OpenedVersionDto, PageSectionDto } from '@drevo-web/shared';

const NEWS_LIST_PAGE_SIZE = 25;

export const mockNewsSections: readonly PageSectionDto[] = [
    { id: 1, name: 'Церковь' },
    { id: 2, name: 'Общество' },
];

/** A version of a news item, as both `/api/v2/news/{id}` and `/api/v2/news-versions/{id}` can answer with it */
export function createNewsVersionDto(options: PageVersionOptions = {}, index = 1): OpenedVersionDto {
    const content = options.content ?? `<p>Текст новости ${index}</p>`;
    return {
        newsItem: createNewsSummaryDto({ title: options.title ?? `Новость ${index}` }, index),
        version: createPageVersionDto(options, index * 10),
        isCurrent: true,
        html: content,
        markup: content,
    };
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
