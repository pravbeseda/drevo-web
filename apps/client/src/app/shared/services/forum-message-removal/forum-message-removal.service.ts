import { CountsInvalidationService } from '../../../services/counts/counts-invalidation.service';
import { ForumDraftService } from '../../../services/forum/forum-draft.service';
import { ForumService } from '../../../services/forum/forum.service';
import { inject, Injectable } from '@angular/core';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { EMPTY, Observable } from 'rxjs';
import { catchError, filter, switchMap, tap } from 'rxjs/operators';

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

/** Deletes a message of a topic for a moderator, who confirms it first: there is no way back. */
@Injectable()
export class ForumMessageRemovalService {
    private readonly forumService = inject(ForumService);
    private readonly drafts = inject(ForumDraftService);
    private readonly confirmation = inject(ConfirmationService);
    private readonly notification = inject(NotificationService);
    private readonly countsInvalidation = inject(CountsInvalidationService);
    private readonly logger = inject(LoggerService).withContext('ForumMessageRemoval');

    /**
     * Emits once the message is gone; only completes when the moderator thinks
     * better of it or the request fails.
     *
     * @param opensTopic - Whether it is the first message of its topic, which the server deletes with it
     */
    delete(topicId: number, messageId: number, opensTopic: boolean): Observable<void> {
        const texts = opensTopic ? TOPIC_TEXTS : MESSAGE_TEXTS;

        return this.confirm(texts).pipe(
            switchMap(() => this.forumService.deleteMessage(messageId)),
            tap(() => {
                this.logger.info('Message deleted', { topicId, messageId, opensTopic });
                // The composer of a topic closed meanwhile has stored the edit it held.
                void this.drafts.discardChange(topicId, messageId);
                this.notification.success(texts.done);
                this.countsInvalidation.invalidate();
            }),
            catchError((error: unknown) => {
                // The error toast has already told the moderator.
                this.logger.error('Failed to delete a message', error);
                return EMPTY;
            }),
        );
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
