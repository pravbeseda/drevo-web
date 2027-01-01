/**
 * Frontend models for article version history
 */

import { ApprovalStatus } from './article';

/**
 * Single article history item (frontend model)
 */
export interface ArticleHistoryItem {
    readonly versionId: number;
    readonly articleId: number;
    readonly title: string;
    readonly author: string;
    readonly date: Date;
    readonly approved: ApprovalStatus;
    readonly isNew: boolean;
    readonly info: string;
    readonly comment: string;
    /** Absent unless the API measured the edit: pending versions only. */
    readonly editSize?: EditSize;
}

/** Characters an edit added and removed against the version its diff compares with. */
export interface EditSize {
    readonly added: number;
    readonly removed: number;
}

/**
 * Paginated article history response (frontend model)
 */
export interface ArticleHistoryResponse {
    readonly items: readonly ArticleHistoryItem[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

/**
 * Parameters for fetching article history
 */
export interface ArticleHistoryParams {
    readonly page?: number;
    readonly pageSize?: number;
    readonly approved?: ApprovalStatus;
    /** The id of the account whose versions to list. */
    readonly authorId?: number;
    readonly articleId?: number;
    readonly excludeCancelled?: boolean;
}
