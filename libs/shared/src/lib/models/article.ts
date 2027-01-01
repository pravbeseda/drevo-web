import { ApprovalStatusDto } from './dto/article.dto';

export interface Article {
    readonly articleId: number;
    readonly title: string;
}

export interface ArticleVersion extends Article {
    readonly versionId: number;
    readonly content: string;
    readonly author: string;
    readonly date: Date;
    readonly redirect: boolean;
    readonly approved: ApprovalStatus;
    readonly info: string;
    readonly comment: string;
    readonly topics: readonly number[];
    /** News only: the day the news item is about. */
    readonly newsDate?: Date;
}

/** A version as its page shows it, its text formatted in `content`. */
export interface ShownVersion extends ArticleVersion {
    /** The markup `content` was formatted from. */
    readonly markup: string;
}

/**
 * Article approval status: -2 (cancelled by author), -1 (rejected), 0 (pending), 1 (approved)
 */
export const ApprovalStatus = {
    Cancelled: -2,
    Rejected: -1,
    Pending: 0,
    Approved: 1,
} as const satisfies Record<string, ApprovalStatusDto>;

export type ApprovalStatus = (typeof ApprovalStatus)[keyof typeof ApprovalStatus];

export type ApprovalClass = 'cancelled' | 'rejected' | 'pending' | 'approved';

export const APPROVAL_CLASS: Record<ApprovalStatus, ApprovalClass> = {
    [ApprovalStatus.Cancelled]: 'cancelled',
    [ApprovalStatus.Rejected]: 'rejected',
    [ApprovalStatus.Pending]: 'pending',
    [ApprovalStatus.Approved]: 'approved',
};

export const APPROVAL_ICONS: Record<ApprovalClass, string> = {
    cancelled: 'block',
    rejected: 'cancel',
    pending: 'schedule',
    approved: 'check_circle',
};

export const APPROVAL_TITLES: Record<ApprovalClass, string> = {
    cancelled: 'Отменена автором',
    rejected: 'Отклонено',
    pending: 'На проверке',
    approved: 'Одобрено',
};

/** How many news and discussion topics an article's tabs list. */
export interface ArticleCounts {
    readonly news: number;
    readonly forum: number;
}

export interface RenameArticleResponse {
    readonly articleId: number;
    readonly title: string;
}

/**
 * Result of resolving an article by title.
 * When not found, carries whether the current user may create it and why not.
 */
export type ArticleFindResult =
    | { readonly found: true; readonly articleId: number }
    | { readonly found: false; readonly canCreate: boolean; readonly reason?: string };

/** Whether the current user may open the editor; a refusal always says why. */
export type EditCheck = { readonly allowed: true } | { readonly allowed: false; readonly reason: string };

export interface CreateArticleRequest {
    readonly title: string;
    readonly content: string;
    readonly info?: string;
}

export interface SaveArticleVersionRequest {
    readonly versionId: number;
    readonly content: string;
    readonly info?: string;
}

/**
 * Result of saving article version
 */
export interface SaveArticleVersionResult {
    readonly articleId: number;
    readonly versionId: number;
    readonly title: string;
    readonly author: string;
    readonly date: Date;
    readonly approved: ApprovalStatus;
}
