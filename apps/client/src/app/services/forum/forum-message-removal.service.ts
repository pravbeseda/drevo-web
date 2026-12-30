import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { ForumDraftService } from './forum-draft.service';
import { ForumService } from './forum.service';
import { inject, Injectable } from '@angular/core';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { Observable, Subject } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';

export interface RemovedMessage {
    readonly topicId: number;
    readonly messageId: number;
    /** Whether it is the first message of its topic, which the server deletes with it. */
    readonly opensTopic: boolean;
}

interface RemovalTexts {
    readonly title: string;
    readonly message: string;
    readonly done: string;
}

const MESSAGE_TEXTS: RemovalTexts = {
    title: 'Удалить сообщение?',
    message: 'Восстановить его будет нельзя.',
    done: 'Сообщение удалено',
};

const TOPIC_TEXTS: RemovalTexts = {
    title: 'Удалить всю тему?',
    message:
        'Это первое сообщение темы: вместе с ним удалится вся тема и все ответы в ней. Восстановить их будет нельзя.',
    done: 'Тема удалена',
};

/**
 * Deletes a message of a topic for a moderator, who confirms it first: there is no way back.
 *
 * Root-scoped, so a confirmed deletion goes through after the moderator has
 * left the topic, and whatever shows the topic by then hears of it.
 */
@Injectable({ providedIn: 'root' })
export class ForumMessageRemovalService {
    private readonly forumService = inject(ForumService);
    private readonly drafts = inject(ForumDraftService);
    private readonly confirmation = inject(ConfirmationService);
    private readonly notification = inject(NotificationService);
    private readonly countsInvalidation = inject(CountsInvalidationService);
    private readonly logger = inject(LoggerService).withContext('ForumMessageRemoval');
    private readonly removedSubject = new Subject<RemovedMessage>();

    /** The messages the server has deleted. */
    readonly removed$: Observable<RemovedMessage> = this.removedSubject.asObservable();

    delete(message: RemovedMessage): void {
        const texts = message.opensTopic ? TOPIC_TEXTS : MESSAGE_TEXTS;

        this.confirm(texts)
            .pipe(switchMap(() => this.forumService.deleteMessage(message.messageId)))
            .subscribe({
                next: () => this.announce(message, texts),
                // The error toast has already told the moderator.
                error: (error: unknown) => this.logger.error('Failed to delete a message', error),
            });
    }

    private announce(message: RemovedMessage, texts: RemovalTexts): void {
        this.logger.info('Message deleted', message);
        // The composer of a topic closed meanwhile has stored the edit it held.
        void this.drafts.discardChange(message.topicId, message.messageId);
        this.notification.success(texts.done);
        this.countsInvalidation.invalidate();
        this.removedSubject.next(message);
    }

    private confirm({ title, message }: RemovalTexts): Observable<string | undefined> {
        return this.confirmation
            .open({
                title,
                message,
                buttons: [
                    { key: 'cancel', label: 'Отмена' },
                    { key: 'confirm', label: 'Удалить', accent: 'danger' },
                ],
            })
            .pipe(filter(result => result === 'confirm'));
    }
}
