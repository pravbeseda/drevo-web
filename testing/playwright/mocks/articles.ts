import { mockUsers } from './users';
import {
    ArticleHistoryItemDto,
    ArticleHistoryResponseDto,
    ArticleSearchResponseDto,
    ArticleSearchResultDto,
    CreateArticleResponseDto,
    ModerationDto,
    ModerationResponseDto,
    OpenedVersionDto,
    PageVersionDto,
    SaveArticleVersionResponseDto,
    VersionComparisonDto,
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

/** What a test says of a version of a page; the rest is made up. */
export interface PageVersionOptions {
    readonly versionId?: number;
    readonly title?: string;
    /** The text, answered both as HTML and as markup. */
    readonly content?: string;
    readonly author?: string;
    readonly createdAt?: string;
    readonly moderation?: ModerationDto;
    readonly summary?: string;
}

interface ArticleVersionOptions extends PageVersionOptions {
    readonly articleId?: number;
    /** The ids of the sections. */
    readonly sections?: readonly number[];
}

export function createPageVersionDto(options: PageVersionOptions, index = 1): PageVersionDto {
    return {
        id: options.versionId ?? index,
        author: { id: mockUsers.authenticated.id, name: options.author ?? mockUsers.authenticated.login },
        createdAt: options.createdAt ?? '2025-01-15T12:00:00',
        moderation: options.moderation ?? 'approved',
        moderatorNote: null,
        summary: options.summary ?? null,
    };
}

/** A version of an article, as both `/api/v2/articles/{id}` and `/api/v2/article-versions/{id}` can answer with it */
export function createArticleVersionDto(options: ArticleVersionOptions = {}, index = 1): OpenedVersionDto {
    const content = options.content ?? `<p>Содержимое статьи ${index}</p>`;
    return {
        article: {
            id: options.articleId ?? index,
            title: options.title ?? `Статья ${index}`,
            isRedirect: false,
            sections: (options.sections ?? []).map(id => ({ id, name: `Раздел ${id}` })),
        },
        version: createPageVersionDto(options, index * 10),
        isCurrent: true,
        html: content,
        markup: content,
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

interface HistoryItemOptions extends PageVersionOptions {
    readonly articleId?: number;
    readonly editSize?: ArticleHistoryItemDto['editSize'];
}

/** Create a single ArticleHistoryItemDto */
export function createArticleHistoryItemDto(options: HistoryItemOptions = {}, index = 1): ArticleHistoryItemDto {
    return {
        page: { id: options.articleId ?? 1, title: options.title ?? 'Статья 1' },
        version: createPageVersionDto(options, index),
        isFirst: false,
        editSize: options.editSize ?? null,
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
        moderation: 'pending',
        author: 'Иван Петров',
        summary: 'Исправлена опечатка',
        createdAt: '2025-03-20T14:30:00',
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
        moderation: 'pending',
    }),
};

/** Create a VersionComparisonDto (response from GET /api/v2/article-versions/{id}/comparison) */
export function createVersionComparisonDto(
    current: PageVersionOptions = {},
    base: PageVersionOptions = {},
): VersionComparisonDto {
    return {
        page: { id: 42, title: current.title ?? 'Тестовая статья' },
        version: createPageVersionDto({ createdAt: '2025-01-02T12:00:00', summary: 'Правка 2', ...current }, 200),
        markup: current.content ?? 'Содержимое версии 2',
        base: {
            version: createPageVersionDto({ createdAt: '2025-01-01T12:00:00', summary: 'Правка 1', ...base }, 199),
            markup: base.content ?? 'Содержимое версии 1',
        },
    };
}

/** Pre-built mock data for diff scenarios */
export const mockDiffData = {
    /** Default version pair for diff page tests (current=200, previous=199) */
    default: createVersionComparisonDto(),
};
