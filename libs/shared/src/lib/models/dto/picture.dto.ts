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
    /** Whether the reader may change the title and the source without a moderator. False for a guest. */
    readonly canEdit: boolean;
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

/** The title and the source, as an upload and a change made at once send them: both, whichever of them is new. */
export interface PictureTextsDto {
    readonly title: string;
    readonly source: string;
}

/** What a member asks a moderator for: the fields of a form, whose `reason` only a deletion has to have. */
export type PictureChangeRequestDto =
    | (PictureTextsDto & { readonly type: 'edit'; readonly reason?: string })
    | (PictureTextsDto & { readonly type: 'replace'; readonly reason?: string; readonly file: File })
    | { readonly type: 'delete'; readonly reason: string };
