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
    /** Whether the reader may change the title and the source at once, without a moderator. */
    readonly canEdit: boolean;
}

export interface PictureEdit {
    readonly title: string;
    readonly source: string;
    /** Why a moderator is asked for the change; a change made at once has none. */
    readonly reason: string | undefined;
}

/** The words a new picture comes with. */
export type PictureDescription = Pick<PictureEdit, 'title' | 'source'>;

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

/** Why the API refused a change: the first message for each field the dialogs show, and the rest. */
export interface PictureChangeErrors {
    readonly title: string | undefined;
    readonly source: string | undefined;
    readonly reason: string | undefined;
    /** About the file, or a refusal no field answers for. */
    readonly other: string | undefined;
}

export interface PictureRefused {
    readonly status: 'refused';
    readonly errors: PictureChangeErrors;
}

/** A deletion refused because of the pages that show the picture. */
export interface PictureInUse {
    readonly status: 'in-use';
    readonly usage: PictureUsage;
}

/** What became of new texts or a new file; `requested` is a change that waits for a moderator. */
export type PictureEditOutcome =
    | { readonly status: 'changed'; readonly picture: Picture }
    | { readonly status: 'requested' }
    /** The uploader's time to change the texts at once is over; a moderator can still be asked. */
    | { readonly status: 'not-editable' }
    | PictureRefused;

/** Why the API refused a new picture: the first message for each field of its form, and the rest. */
export interface PictureUploadErrors {
    readonly title: string | undefined;
    readonly source: string | undefined;
    readonly file: string | undefined;
    /** A refusal no field answers for. */
    readonly other: string | undefined;
}

export type PictureUploadOutcome =
    | { readonly status: 'uploaded'; readonly picture: Picture }
    | { readonly status: 'refused'; readonly errors: PictureUploadErrors };

export type PictureDeletionOutcome =
    { readonly status: 'deleted' } | { readonly status: 'requested' } | PictureInUse | PictureRefused;

/** What became of a decision on a request; only the approval of a deletion can find the picture in use. */
export type PictureDecisionOutcome = { readonly status: 'done' } | PictureInUse;
