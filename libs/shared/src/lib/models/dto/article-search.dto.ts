/**
 * API response interfaces for article search (GET /api/v2/articles)
 * These interfaces represent the raw API response structure
 */

/**
 * The wrapper every v1 endpoint answers in; `/api/v2/` has none
 */
export interface ApiResponse<T> {
    readonly success: boolean;
    readonly data?: T;
    readonly error?: string;
    readonly errorCode?: string;
}

/**
 * Single article search result from API
 */
export interface ArticleSearchResultDto {
    readonly id: number;
    readonly title: string;
    /** The title as HTML, with what the search found in `<mark>`; null outside a search. */
    readonly highlightedTitle: string | null;
}

/**
 * Paginated search response from API
 */
export interface ArticleSearchResponseDto {
    readonly items: readonly ArticleSearchResultDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}
