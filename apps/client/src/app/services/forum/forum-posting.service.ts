import { ForumDraftService, ForumMessageChange } from './forum-draft.service';
import { ForumService } from './forum.service';
import { inject, Injectable, Signal, signal } from '@angular/core';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { ForumNewTopic, ForumPostedMessage, ForumPostErrors, ForumPostOutcome } from '@drevo-web/shared';
import { defer, EMPTY, Observable, of, Subject } from 'rxjs';
import { catchError, finalize, mergeMap, tap } from 'rxjs/operators';

interface SentText {
    readonly topicId: number;
    readonly text: string;
    /** Whether it replaces the text of a posted message; a reply otherwise. */
    readonly edited: boolean;
}

/** A text the forum has taken, and the message it became. */
export type PostedText = SentText & ForumPostedMessage;

/**
 * Sends what is written on the forum: a reply, an edit of a posted message, or a new topic.
 *
 * Root-scoped, so a text on its way outlives the topic it was written in: its
 * draft goes once the forum has it, and whatever shows the topic by then hears of it.
 */
@Injectable({ providedIn: 'root' })
export class ForumPostingService {
    private readonly forumService = inject(ForumService);
    private readonly drafts = inject(ForumDraftService);
    private readonly notification = inject(NotificationService);
    private readonly logger = inject(LoggerService).withContext('ForumPosting');

    private readonly _sendingTopics = signal<ReadonlySet<number>>(new Set());
    private readonly postedSubject = new Subject<PostedText>();

    /** The topics that have a text on its way. */
    readonly sendingTopics: Signal<ReadonlySet<number>> = this._sendingTopics.asReadonly();
    readonly posted$: Observable<PostedText> = this.postedSubject.asObservable();

    /** Emits why the forum refused the reply; only completes when it did not. */
    reply(topicId: number, text: string, parentId: number | undefined): Observable<ForumPostErrors> {
        return this.send({ topicId, text, edited: false }, this.forumService.reply(topicId, text, parentId), () =>
            this.drafts.discardSent(topicId, text),
        );
    }

    /** `reply`, for a change to a posted message. */
    edit(change: ForumMessageChange): Observable<ForumPostErrors> {
        const { topicId, messageId, text } = change;

        return this.send({ topicId, text, edited: true }, this.forumService.editMessage(messageId, text), () =>
            this.drafts.discardSentChange(change),
        );
    }

    /** The form shows the outcome itself; the lists hear of the topic from `posted$`. */
    startTopic(topic: ForumNewTopic): Observable<ForumPostOutcome> {
        return this.forumService.createTopic(topic).pipe(
            tap(outcome => {
                if (outcome.status === 'posted') {
                    this.postedSubject.next({ ...outcome.result, text: topic.text, edited: false });
                }
            }),
        );
    }

    private send(
        sent: SentText,
        outcome$: Observable<ForumPostOutcome>,
        discardDraft: () => Promise<void>,
    ): Observable<ForumPostErrors> {
        const { topicId } = sent;

        return defer(() => {
            this._sendingTopics.update(topics => new Set(topics).add(topicId));
            return outcome$;
        }).pipe(
            mergeMap(outcome => {
                if (outcome.status === 'rejected') {
                    this.logger.warn('Message refused', { topicId, edited: sent.edited, errors: outcome.errors });
                    return of(outcome.errors);
                }
                void discardDraft();
                this.announce({ ...outcome.result, ...sent });
                return EMPTY;
            }),
            catchError((error: unknown) => {
                // The error toast has already told the reader; the text stays for another try.
                this.logger.error('Failed to post a message', error);
                return EMPTY;
            }),
            finalize(() =>
                this._sendingTopics.update(topics => new Set([...topics].filter(topic => topic !== topicId))),
            ),
        );
    }

    private announce(posted: PostedText): void {
        const { topicId, edited, message, approved } = posted;
        this.logger.info(edited ? 'Message edited' : 'Reply posted', { topicId, messageId: message.id, approved });
        if (!approved) {
            this.notification.info('Сообщение отправлено на модерацию и появится после проверки.');
        }
        this.postedSubject.next(posted);
    }
}
