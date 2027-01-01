import { AuthService } from '../../../services/auth/auth.service';
import { RemarkDraft, RemarkDraftService } from '../../../services/remarks/remark-draft.service';
import { RemarkService } from '../../../services/remarks/remark.service';
import { computed, inject, Injectable, signal } from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { PageKind, RemarkList, RemarkOutcome, RemarkQuote } from '@drevo-web/shared';
import { concatMap, defer, EMPTY, Observable, of, Subject } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';

const SEND_FAILED_MESSAGE = 'Не удалось отправить. Текст остался здесь, попробуйте ещё раз.';
const DELETE_FAILED_MESSAGE = 'Не удалось удалить замечание. Попробуйте ещё раз.';

/** How a request of the reader's goes: on its way, or back with a word why it came to nothing. */
export interface RequestState {
    readonly isSending: boolean;
    readonly refusal?: string;
}

/** A draft as its form shows it. */
export type OpenDraft = RemarkDraft & RequestState;

function hasText(draft: RemarkDraft): boolean {
    return draft.text.trim().length > 0;
}

/**
 * The remarks on the edit on the screen and the reader's drafts of new ones, provided by `app-remarks`.
 *
 * A request is not dropped when the reader leaves the page: what they have published is published, and
 * its draft goes with it.
 */
@Injectable()
export class RemarksStore {
    private readonly remarkService = inject(RemarkService);
    private readonly draftService = inject(RemarkDraftService);
    private readonly authService = inject(AuthService);
    private readonly logger = inject(LoggerService).withContext('RemarksStore');

    /** The version on the screen, set by `open`. */
    private version!: { readonly kind: PageKind; readonly id: number };
    /** Every request answers the whole list, so they go one at a time: the last answer is then the latest list. */
    private readonly requestSubject = new Subject<Observable<unknown>>();

    private readonly _list = signal<RemarkList | undefined>(undefined);
    readonly list = this._list.asReadonly();
    private readonly _loadFailed = signal(false);
    readonly loadFailed = this._loadFailed.asReadonly();
    private readonly _drafts = signal<readonly OpenDraft[]>([]);
    readonly drafts = this._drafts.asReadonly();
    private readonly _deletions = signal<ReadonlyMap<number, RequestState>>(new Map());
    /** The remarks asked to be deleted, by id. */
    readonly deletions = this._deletions.asReadonly();

    readonly canAdd = computed(() => this._list()?.canAdd ?? false);
    /** How many drafts «Опубликовать все» sends. */
    readonly readyCount = computed(() => this._drafts().filter(hasText).length);
    readonly isPublishing = computed(() => this._drafts().some(draft => draft.isSending));

    constructor() {
        this.requestSubject.pipe(concatMap(request$ => request$)).subscribe();
    }

    open(kind: PageKind, versionId: number): void {
        this.version = { kind, id: versionId };
        this.reload();
    }

    reload(): void {
        this._loadFailed.set(false);
        this.requestSubject.next(defer(() => this.loadList()));
    }

    /** Asks again what may be done with the remarks, after the requests on their way; a list that did not load is for `reload`. */
    refresh(): void {
        this.requestSubject.next(defer(() => (this._list() ? this.refreshList() : EMPTY)));
    }

    /** Opens one more form, and answers the id of its draft. */
    addDraft(quote?: RemarkQuote): number {
        const last = this._drafts().at(-1);
        const draft: RemarkDraft = {
            id: Math.max(Date.now(), (last?.id ?? 0) + 1),
            versionId: this.version.id,
            text: '',
            quote,
        };
        this._drafts.update(drafts => [...drafts, { ...draft, isSending: false }]);
        this.storeDraft(draft);
        this.logger.info('Remark draft begun', { versionId: draft.versionId, hasQuote: quote !== undefined });
        return draft.id;
    }

    editDraft(id: number, text: string): void {
        this.patchDraft(id, { text, refusal: undefined });
        const draft = this.findDraft(id);
        if (draft) {
            this.storeDraft(draft);
        }
    }

    removeDraft(id: number): void {
        const draft = this.findDraft(id);
        if (draft) {
            this.forgetDraft(draft);
            this.logger.info('Remark draft removed', { versionId: draft.versionId });
        }
    }

    removeAllDrafts(): void {
        const drafts = this._drafts().filter(draft => !draft.isSending);
        drafts.forEach(draft => this.forgetDraft(draft));
        this.logger.info('All remark drafts removed', { count: drafts.length });
    }

    publish(id: number): void {
        const draft = this.findDraft(id);
        if (!draft || draft.isSending || !hasText(draft)) {
            return;
        }
        this.patchDraft(id, { isSending: true, refusal: undefined });
        const login = this.authService.currentUser?.login;
        this.requestSubject.next(
            defer(() => {
                if (this.authService.currentUser?.login === login) {
                    return this.sendDraft(draft);
                }
                // The page outlives a change of the account: the text must not go out under another name.
                this.patchDraft(id, { isSending: false });
                return EMPTY;
            }),
        );
    }

    /** One that is refused stays with its reason, and the rest go on. */
    publishAll(): void {
        this._drafts().forEach(draft => this.publish(draft.id));
    }

    deleteRemark(id: number): void {
        if (this._deletions().get(id)?.isSending) {
            return;
        }
        this.setDeletion(id, { isSending: true, refusal: undefined });
        this.requestSubject.next(defer(() => this.sendDeletion(id)));
    }

    private loadList(): Observable<unknown> {
        return this.remarkService.getList(this.version.kind, this.version.id).pipe(
            tap(list => {
                this._list.set(list);
                this.loadDrafts(list);
            }),
            catchError((error: unknown) => {
                this._loadFailed.set(true);
                this.logger.error('Failed to load the remarks', { versionId: this.version.id, error });
                return EMPTY;
            }),
        );
    }

    private sendDraft(draft: RemarkDraft): Observable<unknown> {
        const { id, versionId, text, quote } = draft;
        const remark = { text: text.trim(), quote };

        return this.write(
            this.remarkService.add(this.version.kind, versionId, remark),
            () => {
                this.forgetDraft(draft);
                this.logger.info('Remark published', { versionId });
            },
            refusal => this.patchDraft(id, { isSending: false, refusal }),
            SEND_FAILED_MESSAGE,
        );
    }

    private sendDeletion(id: number): Observable<unknown> {
        return this.write(
            this.remarkService.delete(id),
            () => {
                this.setDeletion(id, undefined);
                this.logger.info('Remark deleted', { id });
            },
            refusal => this.setDeletion(id, { isSending: false, refusal }),
            DELETE_FAILED_MESSAGE,
        );
    }

    private write(
        outcome$: Observable<RemarkOutcome>,
        onSaved: () => void,
        onRefused: (reason: string) => void,
        failedMessage: string,
    ): Observable<unknown> {
        return outcome$.pipe(
            catchError((error: unknown) => {
                this.logger.error('Failed to send a change of the remarks', error);
                return of<RemarkOutcome>({ status: 'refused', reason: failedMessage, isOutdated: false });
            }),
            switchMap(outcome => {
                if (outcome.status === 'saved') {
                    this._list.set(outcome.list);
                    onSaved();
                    return EMPTY;
                }
                onRefused(outcome.reason);
                return outcome.isOutdated ? this.refreshList() : EMPTY;
            }),
        );
    }

    /** What may be done with the remarks has changed; without an answer the list on the screen is still worth reading. */
    private refreshList(): Observable<unknown> {
        return this.remarkService.getList(this.version.kind, this.version.id).pipe(
            tap(list => this._list.set(list)),
            catchError((error: unknown) => {
                this.logger.warn('Failed to refresh the remarks', error);
                return EMPTY;
            }),
        );
    }

    private loadDrafts({ edit }: RemarkList): void {
        this.draftService
            .load(this.version.kind, this.version.id, edit)
            .subscribe(stored =>
                this._drafts.update(open =>
                    [
                        ...stored
                            .filter(({ id }) => !open.some(draft => draft.id === id))
                            .map(draft => ({ ...draft, isSending: false })),
                        ...open,
                    ].sort((a, b) => a.id - b.id),
                ),
            );
    }

    private storeDraft({ id, versionId, text, quote }: RemarkDraft): void {
        const edit = this._list()?.edit;
        if (edit) {
            this.draftService.save(this.version.kind, edit, { id, versionId, text, quote });
        }
    }

    private forgetDraft(draft: RemarkDraft): void {
        this._drafts.update(drafts => drafts.filter(({ id }) => id !== draft.id));
        this.draftService.remove(this.version.kind, draft);
    }

    private findDraft(id: number): OpenDraft | undefined {
        return this._drafts().find(draft => draft.id === id);
    }

    private patchDraft(id: number, changes: Partial<OpenDraft>): void {
        this._drafts.update(drafts => drafts.map(draft => (draft.id === id ? { ...draft, ...changes } : draft)));
    }

    private setDeletion(id: number, state: RequestState | undefined): void {
        this._deletions.update(deletions => {
            const next = new Map(deletions);
            if (state) {
                next.set(id, state);
            } else {
                next.delete(id);
            }
            return next;
        });
    }
}
