import { ForumDraftService, ForumMessageChange } from '../../../services/forum/forum-draft.service';
import { ForumService } from '../../../services/forum/forum.service';
import { messageExcerpt } from '../../helpers/message-excerpt';
import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { ForumMessage } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { forkJoin, Observable, of } from 'rxjs';
import { filter, map } from 'rxjs/operators';

/** A posted message whose text is being edited. */
export interface EditedMessage {
    readonly id: number;
    /** The start of the message as it is posted. */
    readonly excerpt: string;
    /** The markup the forum holds; absent for a change brought back from a draft, which differs from it anyway. */
    readonly source: string | undefined;
}

/** A message ready to be edited, and the text to go on from. */
export interface LoadedEdit {
    readonly message: EditedMessage;
    readonly text: string;
}

/**
 * The edit of a posted message in a topic's composer: which message it is, and
 * the change left unfinished between visits to the topic. The text itself
 * stays with the composer, which provides this service for itself.
 */
@Injectable()
export class ForumMessageEditService {
    private readonly forumService = inject(ForumService);
    private readonly drafts = inject(ForumDraftService);
    private readonly confirmation = inject(ConfirmationService);
    private readonly document = inject(DOCUMENT);
    private readonly logger = inject(LoggerService).withContext('ForumMessageEdit');

    private readonly _message = signal<EditedMessage | undefined>(undefined);

    /** The message being edited; absent while the composer writes a reply. */
    readonly message = this._message.asReadonly();

    /** A change left unfinished goes before the posted text. */
    load(topicId: number, message: ForumMessage): Observable<LoadedEdit> {
        return forkJoin({
            source: this.forumService.getMessageSource(message.id),
            change: this.drafts.getChange(topicId),
        }).pipe(
            map(({ source, change }) => ({
                message: { id: message.id, excerpt: messageExcerpt(message, this.document), source },
                text: change?.messageId === message.id ? change.text : source,
            })),
        );
    }

    start(message: EditedMessage): void {
        this._message.set(message);
        this.logger.info('Message opened for editing', { messageId: message.id });
    }

    /** Brings back a change left unfinished. */
    resume({ messageId, excerpt }: ForumMessageChange): void {
        this.start({ id: messageId, excerpt, source: undefined });
    }

    stop(): void {
        this._message.set(undefined);
    }

    /** Emits once the edit may be left: a change is dropped only on the reader's word. */
    confirmLeaving(text: string): Observable<undefined> {
        if (text.trim().length === 0 || text === this._message()?.source) {
            return of(undefined);
        }

        return this.confirmation
            .open({
                title: 'Отменить редактирование?',
                message: 'Изменения в сообщении будут потеряны.',
                buttons: [
                    { key: 'cancel', label: 'Продолжить' },
                    { key: 'confirm', label: 'Отменить правку', accent: 'danger' },
                ],
            })
            .pipe(
                filter(result => result === 'confirm'),
                map(() => undefined),
            );
    }

    /** The reader is typing: the change is stored once they pause. */
    keepDraft(topicId: number, message: EditedMessage, text: string): void {
        this.drafts.editChange(this.changeOf(topicId, message, text));
    }

    storeDraft(topicId: number, message: EditedMessage, text: string): void {
        void this.drafts.saveChange(this.changeOf(topicId, message, text));
    }

    /** The change is saved: its draft goes, unless the reader has written on since. */
    discardSentDraft(topicId: number, { id, excerpt }: EditedMessage, sentText: string): void {
        void this.drafts.discardSentChange({ topicId, messageId: id, excerpt, text: sentText });
    }

    /** A text the forum already holds is no change: stored blank, it deletes the draft. */
    private changeOf(topicId: number, { id, excerpt, source }: EditedMessage, text: string): ForumMessageChange {
        return { topicId, messageId: id, excerpt, text: text === source ? '' : text };
    }
}
