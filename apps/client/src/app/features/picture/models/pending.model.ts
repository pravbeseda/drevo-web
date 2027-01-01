import { PictureDescription, PicturePending } from '@drevo-web/shared';

export type PendingAction = 'cancel' | 'approve' | 'reject';

export interface PendingDecision {
    readonly pending: PicturePending;
    readonly action: PendingAction;
    /** The texts a moderator approves in place of the ones asked for; absent when they are left as they are. */
    readonly correction?: PictureDescription;
}
