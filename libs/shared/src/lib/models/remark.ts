/** A stretch of the markup of one version of the page, in UTF-16 code units; `to` is not included. */
export interface RemarkPlace {
    readonly versionId: number;
    readonly from: number;
    readonly to: number;
}

/** The words a remark is about, as the reviewer saw them. */
export interface RemarkQuote {
    readonly text: string;
    /** Absent when the words stand in no markup, as the caption of a picture. */
    readonly place?: RemarkPlace;
}

export interface Remark {
    /** Tells remarks apart; a `number` can come again after a deletion. */
    readonly id: number;
    readonly number: number;
    readonly author: string;
    /** The version the reviewer read. */
    readonly versionId: number;
    readonly text: string;
    /** Absent when the remark is about the whole edit. */
    readonly quote?: RemarkQuote;
    readonly writtenAt: Date;
    /** What the reader may do with it now. */
    readonly allowed: readonly 'delete'[];
}

/** The versions of one author on a page, up to the one a moderator approves or rejects. */
export interface RemarkedEdit {
    readonly pageId: number;
    readonly authorId?: number;
    /** Whether one of its versions waits for a moderator. */
    readonly isOpen: boolean;
    /** Its newest version, which may be newer than the one on the screen. */
    readonly lastVersionId: number;
}

/** The remarks of an edit, the same on each of its versions. */
export interface RemarkList {
    readonly edit: RemarkedEdit;
    /** Whether the reader may write a remark on it. */
    readonly canAdd: boolean;
    readonly remarks: readonly Remark[];
}

export interface NewRemark {
    readonly text: string;
    readonly quote?: RemarkQuote;
}

/** What came of writing or deleting a remark, where the API answered with a word for the reader. */
export type RemarkOutcome =
    | { readonly status: 'saved'; readonly list: RemarkList }
    | {
          readonly status: 'refused';
          readonly reason: string;
          /** Whether the edit has changed under the list on the screen. */
          readonly isOutdated: boolean;
      };
