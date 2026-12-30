export interface PictureMemberDto {
    /** `users.id`. */
    readonly id: number;
    /** Null for an account without a name. */
    readonly name: string | null;
}

export interface PictureDto {
    readonly id: number;
    readonly title: string;
    /** The title as HTML, with what the search found in `<mark>`; null outside a search. */
    readonly highlightedTitle: string | null;
    /** Null until somebody edits a picture older than the field. */
    readonly source: string | null;
    /** A ready path, new for every new file; so is `thumbnailUrl`. */
    readonly imageUrl: string;
    readonly thumbnailUrl: string;
    readonly width: number;
    readonly height: number;
    readonly uploader: PictureMemberDto;
    readonly uploadedAt: string;
}

export interface PicturesListResponseDto {
    readonly items: readonly PictureDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export type PictureRequestType = 'edit' | 'replace' | 'delete';

/** A change a member asks a moderator for. */
export interface PictureRequestDto {
    readonly id: number;
    readonly type: PictureRequestType;
    /** As it is now. */
    readonly picture: PictureDto;
    /** Null in a deletion, as `source` is. */
    readonly title: string | null;
    readonly source: string | null;
    /** The file asked for, in a `replace` only. */
    readonly imageUrl: string | null;
    readonly reason: string | null;
    readonly requester: PictureMemberDto;
    readonly requestedAt: string;
}

export interface PictureRequestListResponseDto {
    readonly items: readonly PictureRequestDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

/** An article or a news item that shows the picture. */
export interface PictureShowingPageDto {
    readonly id: number;
    readonly title: string;
}

export interface PictureUsageDto {
    readonly articles: readonly PictureShowingPageDto[];
    readonly news: readonly PictureShowingPageDto[];
}

/** A picture as the v1 writes answer it, until they move to /api/v2 too (#673). */
export interface PictureV1Dto {
    readonly pic_id: number;
    readonly pic_folder: string;
    readonly pic_title: string;
    readonly pic_source: string | null;
    readonly pic_user: string | null;
    readonly pic_date: string;
    readonly pic_width: number;
    readonly pic_height: number;
}

/** What the v1 writes answer when the change went to a moderator; nobody reads the rest of it. */
export interface PictureChangeSentV1Dto {
    readonly pending: true;
}
