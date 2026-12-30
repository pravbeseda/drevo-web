import { ForumDraftService, ForumMessageChange } from '../../../services/forum/forum-draft.service';
import { ForumService } from '../../../services/forum/forum.service';
import { messageExcerpt } from '../../helpers/message-excerpt';
import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { ForumMessage } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { forkJoin, Observable, of } from 'rxjs';
import { filter, map, tap } from 'rxjs/operators';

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
 * The edit of a posted message in a topic's composer: which message it is, its
 * text, and the change left unfinished between visits to the topic. The reply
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
    private readonly _text = signal('');

    /** The message being edited; absent while the composer writes a reply. */
    readonly message = this._message.asReadonly();
    readonly text = this._text.asReadonly();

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

    start({ message, text }: LoadedEdit): void {
        this._message.set(message);
        this._text.set(text);
        this.logger.info('Message opened for editing', { messageId: message.id });
    }

    /** Brings back a change left unfinished. */
    resume({ messageId, excerpt, text }: ForumMessageChange): void {
        this.start({ message: { id: messageId, excerpt, source: undefined }, text });
    }

    stop(): void {
        this._message.set(undefined);
        this._text.set('');
    }

    /** The reader is typing: the change is stored once they pause. */
    type(topicId: number, text: string): void {
        this._text.set(text);
        const change = this.change(topicId);
        if (change) {
            this.drafts.editChange(change);
        }
    }

    /** Stores the change at once. */
    store(topicId: number): void {
        const change = this.change(topicId);
        if (change) {
            void this.drafts.saveChange(change);
        }
    }

    /** Emits once nothing is edited any more: a change is dropped only on the reader's word. */
    leave(topicId: number): Observable<undefined> {
        return (this.isChanged() ? this.confirmLeaving() : of(undefined)).pipe(tap(() => this.discard(topicId)));
    }

    /** Ends the edit and drops the change. */
    discard(topicId: number): void {
        this._text.set('');
        // A blank text deletes what is stored of the change.
        this.store(topicId);
        this.stop();
    }

    /**
     * The forum took `text`, and the message is now `posted`. That ends the
     * edit, unless the reader has written on since: they are then changing what
     * was just saved.
     */
    settle(topicId: number, { id, excerpt }: EditedMessage, text: string, posted: ForumMessage): void {
        void this.drafts.discardSentChange({ topicId, messageId: id, excerpt, text });
        if (this._message()?.id !== id) {
            return;
        }
        if (this._text() === text) {
            this.stop();
        } else {
            this._message.set({ id, excerpt: messageExcerpt(posted, this.document), source: text });
        }
    }

    private isChanged(): boolean {
        return this._text().trim().length > 0 && this._text() !== this._message()?.source;
    }

    private confirmLeaving(): Observable<undefined> {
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

    /** What is stored of the edit: a text the forum already holds is no change, and stored blank it deletes the draft. */
    private change(topicId: number): ForumMessageChange | undefined {
        const message = this._message();
        const text = this._text();
        return (
            message && {
                topicId,
                messageId: message.id,
                excerpt: message.excerpt,
                text: text === message.source ? '' : text,
            }
        );
    }
}
