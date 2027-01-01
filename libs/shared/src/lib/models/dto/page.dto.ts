import { MemberDto } from './member.dto';
import { NewsSummaryDto } from './news.dto';

/** A section of the articles or of the news. */
export interface PageSectionDto {
    readonly id: number;
    readonly name: string;
}

/** What `/api/v2/` names the statuses v1 has the numbers of `ApprovalStatusDto` for. */
export type ModerationDto = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** A version of an article or of a news item, the same in every answer that has one. */
export interface PageVersionDto {
    readonly id: number;
    /** Null for one old version of an article nobody knows the author of. */
    readonly author: MemberDto | null;
    /** ISO 8601. */
    readonly createdAt: string;
    readonly moderation: ModerationDto;
    readonly moderatorNote: string | null;
    /** What the author wrote of the edit. */
    readonly summary: string | null;
}

/** The page a version is of, where nothing more is said of it. */
export interface PageTitleDto {
    readonly id: number;
    readonly title: string;
}

/** An article without its text. */
export interface ArticleSummaryDto {
    readonly id: number;
    readonly title: string;
    readonly isRedirect: boolean;
    readonly sections: readonly PageSectionDto[];
}

type PageDto = { readonly article: ArticleSummaryDto } | { readonly newsItem: NewsSummaryDto };

/** A page with the version it shows (GET /api/v2/articles/{id}, /api/v2/news/{id}). */
export type OpenedPageDto = PageDto & {
    readonly version: PageVersionDto;
    /** The text, its wiki markup rendered. */
    readonly html: string;
};

/** A version of a page (GET /api/v2/article-versions/{id}, /api/v2/news-versions/{id}). */
export type OpenedVersionDto = OpenedPageDto & {
    /** Whether it is the approved version the page shows. */
    readonly isCurrent: boolean;
    /** The text as an edit starts from it, its lines ended by `\n` alone. */
    readonly markup: string;
};
