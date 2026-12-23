import { PicturePendingType } from './dto/picture.dto';

export type { PicturePendingType };

export interface Picture {
    readonly id: number;
    readonly folder: string;
    readonly title: string;
    /** Absent until somebody edits a picture older than the field. */
    readonly source: string | undefined;
    readonly highlightedTitle?: string;
    readonly user: string;
    readonly date: Date;
    readonly width: number | undefined;
    readonly height: number | undefined;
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

export interface PicturePending {
    readonly id: number;
    readonly pictureId: number;
    readonly pendingType: PicturePendingType;
    readonly title: string | undefined;
    readonly source: string | undefined;
    readonly reason: string | undefined;
    readonly width: number | undefined;
    readonly height: number | undefined;
    readonly user: string;
    readonly date: Date;
    /** Absent when the picture has been deleted — see isPictureDeleted. */
    readonly currentTitle: string | undefined;
    readonly currentSource: string | undefined;
    readonly currentThumbnailUrl: string | undefined;
    readonly currentWidth: number | undefined;
    readonly currentHeight: number | undefined;
    readonly pendingImageUrl: string | undefined;
    /** The picture was deleted while this pending change was queued. */
    readonly isPictureDeleted: boolean;
}

export interface PicturePendingListResponse {
    readonly items: readonly PicturePending[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export interface PictureArticle {
    readonly id: number;
    readonly title: string;
}
