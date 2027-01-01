import { PageSectionDto } from './page.dto';

/** The news sections, in the order the site shows them (GET /api/v2/news-sections). */
export interface NewsSectionsResponseDto {
    readonly items: readonly PageSectionDto[];
}

/** A news item without its text: one of GET /api/v2/news, and the page a news version is of. */
export interface NewsSummaryDto {
    readonly id: number;
    readonly title: string;
    /** `YYYY-MM-DD`; `null` when the news item has no date. */
    readonly publishedOn: string | null;
    readonly section: PageSectionDto | null;
}

export interface NewsListResponseDto {
    readonly items: readonly NewsSummaryDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

/** Request body of POST /api/news/create. */
export interface CreateNewsRequestDto {
    readonly title: string;
    /** `YYYY-MM-DD` */
    readonly newsDate: string;
    readonly topic: number;
    readonly content: string;
    readonly info?: string;
}

/** Request body of POST /api/news/{id}/meta (moderator only); at least one field. */
export interface NewsMetaRequestDto {
    readonly title?: string;
    /** `YYYY-MM-DD` */
    readonly newsDate?: string;
    readonly topic?: number;
    readonly rank?: number;
    /** 0 — the next mailing, 1 — not mailed. */
    readonly numlist?: number;
}

export interface NewsMetaResponseDto {
    readonly articleId: number;
    readonly title: string;
    readonly newsDate: string | null;
    readonly topics: readonly number[];
    readonly rank: number;
    readonly numlist: number;
}
