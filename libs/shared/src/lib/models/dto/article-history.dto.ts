/**
 * API request/response interfaces for the versions of articles and news
 * (GET /api/v2/article-versions, /api/v2/news-versions)
 */

import { ModerationDto, PageTitleDto, PageVersionDto } from './page.dto';

/** The filters narrow the list together. */
export interface ArticleHistoryRequestDto {
    readonly page?: number;
    readonly pageSize?: number;
    readonly moderation?: ModerationDto;
    /** `users.id`. */
    readonly authorId?: number;
    readonly pageId?: number;
    readonly excludeCancelled?: boolean;
}

/** A version of a page, as a list shows it */
export interface ArticleHistoryItemDto {
    readonly page: PageTitleDto;
    readonly version: PageVersionDto;
    /** Whether the page began with it: there is no earlier version to compare it with. */
    readonly isFirst: boolean;
    /** In characters; null for all but a moderator, and for a version that does not wait for one. */
    readonly editSize: { readonly added: number; readonly removed: number } | null;
}

/**
 * Paginated history response from API
 */
export interface ArticleHistoryResponseDto {
    readonly items: readonly ArticleHistoryItemDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}
