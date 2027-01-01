import { MemberDto } from './member.dto';
import { PageTitleDto } from './page.dto';

/** A stretch of the `markup` of one version of the page, in UTF-16 code units; `to` is not included. */
export interface RemarkPlaceDto {
    readonly versionId: number;
    readonly from: number;
    readonly to: number;
}

/** The words a remark is about, as the reviewer saw them. */
export interface RemarkQuoteDto {
    readonly text: string;
    /** Null when the words stand in no markup, as the caption of a picture. */
    readonly place: RemarkPlaceDto | null;
}

export interface RemarkDto {
    /** Tells remarks apart; a `number` can come again after a deletion. */
    readonly id: number;
    readonly number: number;
    readonly author: MemberDto;
    /** The version the reviewer read. */
    readonly versionId: number;
    readonly text: string;
    /** Null for a remark about the whole edit. */
    readonly quote: RemarkQuoteDto | null;
    /** ISO 8601. */
    readonly writtenAt: string;
    readonly allowed: readonly 'delete'[];
}

/** The edit the remarks are on: the versions of one author on a page, up to the one a moderator decides. */
export interface RemarkedEditDto {
    readonly page: PageTitleDto;
    /** Null for one old version of an article nobody knows the author of. */
    readonly author: MemberDto | null;
    readonly isOpen: boolean;
    readonly lastVersionId: number;
}

/** GET and POST /api/v2/article-versions/{id}/remarks and /api/v2/news-versions/{id}/remarks, DELETE /api/v2/edit-remarks/{id} */
export interface RemarkListDto {
    readonly edit: RemarkedEditDto;
    readonly canAdd: boolean;
    readonly remarks: readonly RemarkDto[];
}
