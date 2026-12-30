import { PictureRequestType } from './dto/picture.dto';

export interface Picture {
    readonly id: number;
    readonly title: string;
    /** Absent until somebody edits a picture older than the field. */
    readonly source: string | undefined;
    readonly highlightedTitle?: string;
    readonly user: string;
    readonly date: Date;
    readonly width: number;
    readonly height: number;
    readonly imageUrl: string;
    readonly thumbnailUrl: string;
}

export interface PictureEdit {
    readonly title: string;
    readonly source: string;
    /** Why a non-moderator asks for the change. */
    readonly reason: string | undefined;
}

export interface PictureBatchResponse {
    readonly items: readonly Picture[];
    readonly notFoundIds: readonly number[];
}

export interface PictureListResponse {
    readonly items: readonly Picture[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export interface PictureListParams {
    readonly query?: string;
    readonly page?: number;
    readonly pageSize?: number;
}

export interface PictureMember {
    readonly id: number;
    /** Empty for an account without a name. */
    readonly name: string;
}

/** A change to a picture, or its deletion, that waits for a moderator. */
export interface PicturePending {
    readonly id: number;
    readonly type: PictureRequestType;
    /** As it is now. */
    readonly picture: Picture;
    readonly title: string | undefined;
    readonly source: string | undefined;
    readonly reason: string | undefined;
    /** The new file; absent when it stays. */
    readonly imageUrl: string | undefined;
    readonly requester: PictureMember;
    readonly date: Date;
}

export interface PicturePendingListResponse {
    readonly items: readonly PicturePending[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export interface PictureShowingPage {
    readonly id: number;
    readonly title: string;
}

/** The pages that show a picture; one that any page shows cannot be deleted. */
export interface PictureUsage {
    readonly articles: readonly PictureShowingPage[];
    readonly news: readonly PictureShowingPage[];
}
