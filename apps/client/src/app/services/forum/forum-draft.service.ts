import { AuthService } from '../auth/auth.service';
import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Draft, DraftInput, DraftStorageService, LoggerService } from '@drevo-web/core';
import {
    catchError,
    debounceTime,
    distinctUntilChanged,
    from,
    map,
    Observable,
    of,
    Subject,
    switchMap,
    tap,
} from 'rxjs';

export const FORUM_DRAFT_SAVE_DEBOUNCE_MS = 3000;

const REPLY_ROUTE_PREFIX = '/forum/topic/';
const CHANGE_ROUTE_PREFIX = '/forum/edit/';

/** A change to a posted message the reader has started and not saved. */
export interface ForumMessageChange {
    readonly topicId: number;
    readonly messageId: number;
    /** The start of the message as it is posted, to tell the reader which one it is. */
    readonly excerpt: string;
    readonly text: string;
}

function replyRoute(topicId: number): string {
    return `${REPLY_ROUTE_PREFIX}${topicId}`;
}

function replyDraft(topicId: number, text: string): DraftInput {
    return { route: replyRoute(topicId), title: '', text };
}

function changeRoutePrefix(topicId: number): string {
    return `${CHANGE_ROUTE_PREFIX}${topicId}/`;
}

function changeDraft({ topicId, messageId, excerpt, text }: ForumMessageChange): DraftInput {
    return { route: `${changeRoutePrefix(topicId)}${messageId}`, title: excerpt, text };
}

function replyTexts(drafts: readonly Draft[]): ReadonlyMap<string, string> {
    return new Map(
        drafts.filter(draft => draft.route.startsWith(REPLY_ROUTE_PREFIX)).map(({ route, text }) => [route, text]),
    );
}

/**
 * What a reader has written in each topic and left unsent: a reply, and apart
 * from it a change to a posted message. The topic list marks the topics that
 * hold a reply; the composer brings both back.
 */
@Injectable({ providedIn: 'root' })
export class ForumDraftService {
    private readonly storage = inject(DraftStorageService);
    private readonly logger = inject(LoggerService).withContext('ForumDraftService');

    /** The stored replies by route. */
    private readonly _replies = signal<ReadonlyMap<string, string>>(new Map());
    private readonly editSubject = new Subject<void>();
    private pending: DraftInput | undefined;
    /** After the session ends the storage still keeps the reply, but the list of a signed-out reader stays empty. */
    private signedIn = false;
    /** Writes run one after another, so a later one never lands before an earlier one. */
    private writes: Promise<void> = Promise.resolve();

    /** The unsent reply by topic id. */
    readonly drafts: Signal<ReadonlyMap<number, string>> = computed(
        () =>
            new Map(
                [...this._replies()].map(([route, text]) => [Number(route.slice(REPLY_ROUTE_PREFIX.length)), text]),
            ),
    );

    constructor() {
        inject(AuthService)
            .user$.pipe(
                map(user => user?.login),
                distinctUntilChanged(),
                tap(login => (this.signedIn = login !== undefined)),
                switchMap(login => (login === undefined ? of([]) : this.loadAll())),
                takeUntilDestroyed(),
            )
            .subscribe(drafts => this._replies.set(replyTexts(drafts)));

        this.editSubject
            .pipe(debounceTime(FORUM_DRAFT_SAVE_DEBOUNCE_MS), takeUntilDestroyed())
            .subscribe(() => void this.savePending());
    }

    /** As every write asked for so far leaves it. */
    async get(topicId: number): Promise<string | undefined> {
        await this.writes;
        return this.read(replyRoute(topicId));
    }

    /** The reader is typing: the text is stored once they pause. */
    edit(topicId: number, text: string): void {
        this.schedule(replyDraft(topicId, text));
    }

    /** Stores the text at once, superseding a pending edit; a blank one deletes the draft. */
    save(topicId: number, text: string): Promise<void> {
        return this.store(replyDraft(topicId, text));
    }

    /** The reply went out: its draft goes with it, unless the reader has written on since. */
    discardSent(topicId: number, sentText: string): Promise<void> {
        return this.discard(replyDraft(topicId, sentText));
    }

    /** The latest unsaved change to a message of the topic; as `get`, after the writes asked for so far. */
    async getChange(topicId: number): Promise<ForumMessageChange | undefined> {
        await this.writes;
        const prefix = changeRoutePrefix(topicId);
        try {
            const draft = (await this.storage.getAll()).find(({ route }) => route.startsWith(prefix));
            return (
                draft && {
                    topicId,
                    messageId: Number(draft.route.slice(prefix.length)),
                    excerpt: draft.title,
                    text: draft.text,
                }
            );
        } catch (error: unknown) {
            this.logger.error('Failed to read a message change', error);
            return undefined;
        }
    }

    /** `edit`, for a change to a message. */
    editChange(change: ForumMessageChange): void {
        this.schedule(changeDraft(change));
    }

    /** `save`, for a change to a message. */
    saveChange(change: ForumMessageChange): Promise<void> {
        return this.store(changeDraft(change));
    }

    /** `discardSent`, for a change to a message. */
    discardSentChange(change: ForumMessageChange): Promise<void> {
        return this.discard(changeDraft(change));
    }

    /** The message is deleted, and there is nothing left to change. */
    discardChange(topicId: number, messageId: number): Promise<void> {
        return this.store(changeDraft({ topicId, messageId, excerpt: '', text: '' }));
    }

    private async read(route: string): Promise<string | undefined> {
        try {
            const draft = await this.storage.getByRoute(route);
            return draft?.text;
        } catch (error: unknown) {
            this.logger.error('Failed to read a draft', error);
            return undefined;
        }
    }

    private schedule(draft: DraftInput): void {
        if (this.pending && this.pending.route !== draft.route) {
            void this.savePending();
        }
        this.pending = draft;
        this.editSubject.next();
    }

    private store(draft: DraftInput): Promise<void> {
        if (this.pending?.route === draft.route) {
            this.pending = undefined;
        }
        this.writes = this.writes.then(() => this.write(draft));
        return this.writes;
    }

    private discard(sent: DraftInput): Promise<void> {
        if (this.pending?.route === sent.route) {
            // The stored copy lags behind an unsaved edit, so only the edit tells whether the reader wrote on.
            return this.pending.text === sent.text ? this.store({ ...sent, text: '' }) : this.writes;
        }
        this.writes = this.writes.then(() => this.deleteIfUnchanged(sent));
        return this.writes;
    }

    private async deleteIfUnchanged(sent: DraftInput): Promise<void> {
        if ((await this.read(sent.route)) === sent.text) {
            await this.write({ ...sent, text: '' });
        }
    }

    private async write(draft: DraftInput): Promise<void> {
        const { route, text } = draft;
        const hasText = text.trim().length > 0;
        // A blank field always deletes: the list of drafts may not have loaded yet to say there is none.
        if (hasText && this._replies().get(route) === text) {
            return;
        }

        try {
            if (hasText) {
                await this.storage.save(draft);
            } else {
                await this.storage.deleteByRoute(route);
            }
        } catch (error: unknown) {
            this.logger.error('Failed to store a draft', error);
            return;
        }

        if (!this.signedIn || !route.startsWith(REPLY_ROUTE_PREFIX)) {
            return;
        }
        this._replies.update(replies => {
            const next = new Map(replies);
            if (hasText) {
                next.set(route, text);
            } else {
                next.delete(route);
            }
            return next;
        });
    }

    private savePending(): Promise<void> {
        const { pending } = this;
        return pending ? this.store(pending) : Promise.resolve();
    }

    private loadAll(): Observable<readonly Draft[]> {
        return from(this.storage.getAll()).pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to load the drafts', error);
                return of([]);
            }),
        );
    }
}
