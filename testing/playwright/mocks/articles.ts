import { mockUsers } from './users';
import {
    ArticleHistoryItemDto,
    ArticleHistoryResponseDto,
    ArticleSearchResponseDto,
    ArticleSearchResultDto,
    ArticleVersionDto,
    CreateArticleResponseDto,
    ModerationResponseDto,
    SaveArticleVersionResponseDto,
    VersionForDiffDto,
    VersionPairsResponseDto,
} from '@drevo-web/shared';

/** Create a single ArticleSearchResultDto with overrides */
function createArticleDto(overrides: Partial<ArticleSearchResultDto> = {}, index = 1): ArticleSearchResultDto {
    return {
        id: index,
        title: `Статья ${index}`,
        highlightedTitle: null,
        ...overrides,
    };
}

/** Create a list of ArticleSearchResultDtos */
function createArticleDtoList(count: number, startId = 1): ArticleSearchResultDto[] {
    return Array.from({ length: count }, (_, i) => createArticleDto({}, startId + i));
}

const DEFAULT_PAGE_SIZE = 25;

/** The envelope every paginated list endpoint returns, whatever the item type. */
interface PaginatedResponse<TItem> {
    readonly items: readonly TItem[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

function createPaginatedResponse<TItem>(
    items: readonly TItem[],
    overrides: Partial<Omit<PaginatedResponse<TItem>, 'items'>> = {},
): PaginatedResponse<TItem> {
    const total = overrides.total ?? items.length;
    const pageSize = overrides.pageSize ?? DEFAULT_PAGE_SIZE;
    return {
        items,
        total,
        page: overrides.page ?? 1,
        pageSize,
        totalPages: overrides.totalPages ?? Math.max(1, Math.ceil(total / pageSize)),
    };
}

/** Create a paginated articles search response */
export function createArticlesSearchResponse(
    items: readonly ArticleSearchResultDto[],
    overrides: Partial<Omit<ArticleSearchResponseDto, 'items'>> = {},
): ArticleSearchResponseDto {
    return createPaginatedResponse(items, overrides);
}

/** Pre-built mock data sets for common scenarios */
export const mockArticleData = {
    /** List of 5 articles for main page */
    smallList: createArticleDtoList(5),

    /** List of 25 articles (full page) */
    fullPage: createArticleDtoList(25),
};

/** Create a single ArticleVersionDto (for show/version-show endpoints) */
export function createArticleVersionDto(overrides: Partial<ArticleVersionDto> = {}, index = 1): ArticleVersionDto {
    return {
        articleId: index,
        title: `Статья ${index}`,
        redirect: 0,
        versionId: index * 10,
        content: `<p>Содержимое статьи ${index}</p>`,
        author: 'testuser',
        date: '2025-01-15T12:00:00',
        approved: 1,
        new: false,
        info: '',
        comment: '',
        topics: [],
        ...overrides,
    };
}

/**
 * Build a `.pic` table fragment linking to `/pictures/NN`.
 * The thumbnail `src` is a placeholder — tests mock the thumbs route and
 * never assert the path, so it need not match the real folder scheme.
 */
export function createPictureContentHtml(pictureId: number): string {
    return (
        `<table class="pic"><tr><td class="picimage">` +
        `<a href="/pictures/${pictureId}">` +
        `<img class="noborder" src="/images/thumbs/test.jpg" alt="Тестовая иллюстрация" />` +
        `</a></td></tr></table>`
    );
}

/** Create a single ArticleHistoryItemDto */
export function createArticleHistoryItemDto(
    overrides: Partial<ArticleHistoryItemDto> = {},
    index = 1,
): ArticleHistoryItemDto {
    return {
        versionId: index,
        articleId: 1,
        title: 'Статья 1',
        author: 'testuser',
        date: '2025-01-15T12:00:00',
        approved: 1,
        new: false,
        info: '',
        comment: '',
        ...overrides,
    };
}

/** Create a paginated article history response */
export function createArticleHistoryResponse(
    items: readonly ArticleHistoryItemDto[],
    overrides: Partial<Omit<ArticleHistoryResponseDto, 'items'>> = {},
): ArticleHistoryResponseDto {
    return createPaginatedResponse(items, overrides);
}

/** Pre-built mock data for article view scenarios */
export const mockArticleViewData = {
    /** Single article version for the article page (article ID 42) */
    single: createArticleVersionDto({
        articleId: 42,
        versionId: 420,
        title: 'Тестовая статья',
        content: '<p>Содержимое тестовой статьи</p>',
    }),

    /** Version for the version tab (version ID 99, article ID 42) */
    version: createArticleVersionDto({
        articleId: 42,
        versionId: 99,
        title: 'Тестовая статья',
        approved: 0,
        author: 'Иван Петров',
        info: 'Исправлена опечатка',
        date: '2025-03-20T14:30:00',
    }),

    /** History items for the history tab */
    historyItems: [
        createArticleHistoryItemDto({ versionId: 1, articleId: 42, title: 'Тестовая статья' }, 1),
        createArticleHistoryItemDto({ versionId: 2, articleId: 42, title: 'Тестовая статья' }, 2),
    ] as const satisfies readonly ArticleHistoryItemDto[],
};

/** Create a SaveArticleVersionResponseDto (response from POST /api/articles/save) */
export function createSaveArticleVersionResponseDto(
    overrides: Partial<SaveArticleVersionResponseDto> = {},
): SaveArticleVersionResponseDto {
    return {
        articleId: 42,
        versionId: 421,
        title: 'Тестовая статья',
        content: '<p>Содержимое тестовой статьи</p>',
        author: 'testuser',
        date: '2025-01-15T13:00:00',
        approved: 0,
        ...overrides,
    };
}

/** Create a CreateArticleResponseDto (response from POST /api/articles/create) */
export function createCreateArticleResponseDto(
    overrides: Partial<CreateArticleResponseDto> = {},
): CreateArticleResponseDto {
    return {
        articleId: 77,
        versionId: 771,
        title: 'НОВАЯ СТАТЬЯ',
        author: 'testuser',
        date: '2025-01-15T13:00:00',
        approved: 0,
        ...overrides,
    };
}

/** Create a ModerationResponseDto (response from POST /api/articles/moderate) */
export function createModerationResponseDto(overrides: Partial<ModerationResponseDto> = {}): ModerationResponseDto {
    return {
        versionId: 420,
        articleId: 42,
        approved: 1,
        ...overrides,
    };
}

/** Pre-built mock data for article edit scenarios */
export const mockArticleEditData = {
    /** Version loaded for editing (article ID 42, version ID 420) */
    version: createArticleVersionDto({
        articleId: 42,
        versionId: 420,
        title: 'Тестовая статья',
        content: 'Исходный текст статьи',
        approved: 0,
    }),
};

/** Create a single VersionForDiffDto with overrides */
function createVersionForDiffDto(overrides: Partial<VersionForDiffDto> = {}, index = 1): VersionForDiffDto {
    return {
        articleId: 42,
        versionId: index * 100,
        content: `Содержимое версии ${index}`,
        author: mockUsers.authenticated.login,
        date: `2025-01-${String(index).padStart(2, '0')}T12:00:00`,
        title: 'Тестовая статья',
        info: `Правка ${index}`,
        approved: 1,
        ...overrides,
    };
}

/** Create a VersionPairsResponseDto (response from GET /api/articles/versionpairs) */
export function createVersionPairsResponse(
    current: Partial<VersionForDiffDto> = {},
    previous: Partial<VersionForDiffDto> = {},
): VersionPairsResponseDto {
    return {
        current: createVersionForDiffDto({ versionId: 200, ...current }, 2),
        previous: createVersionForDiffDto({ versionId: 199, ...previous }, 1),
    };
}

/** Pre-built mock data for diff scenarios */
export const mockDiffData = {
    /** Default version pair for diff page tests (current=200, previous=199) */
    default: createVersionPairsResponse(),
};
