import { ForumDraftService, ForumMessageChange } from '../../../services/forum/forum-draft.service';
import { ForumService } from '../../../services/forum/forum.service';
import { forumEditorExtensions, messageEditKeymap } from '../../helpers/forum-editor-extensions';
import { quoteForumText } from '../../helpers/forum-quote';
import { htmlToLines } from '../../helpers/html-to-text';
import { messageExcerpt } from '../../helpers/message-excerpt';
import { EditedMessage, ForumMessageEditService } from '../../services/forum-message-edit/forum-message-edit.service';
import { TopicListPagesService } from '../../services/topic-list-pages/topic-list-pages.service';
import { ForumSendBarComponent } from '../forum-send-bar/forum-send-bar.component';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    Injector,
    computed,
    inject,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { EditorComponent } from '@drevo-web/editor';
import { ForumMessage, ForumPostedMessage, ForumPostErrors, ForumPostOutcome } from '@drevo-web/shared';
import { IconComponent } from '@drevo-web/ui/icon';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { BehaviorSubject, EMPTY, forkJoin, Observable, Subject } from 'rxjs';
import { catchError, filter, finalize, first, switchMap, tap } from 'rxjs/operators';

/** The status the forum answers with when the reader may no longer edit the message. */
const FORBIDDEN_STATUS = 403;

/** What went to the server, to tell on its answer whether the field still holds it. */
interface SentText {
    readonly topicId: number;
    readonly text: string;
    /** Absent for a reply. */
    readonly editing: EditedMessage | undefined;
}

/** A message to open for editing. */
interface EditRequest {
    readonly message: ForumMessage;
    /** Whether a reply the reader has started may be set aside for it. */
    readonly overReply: boolean;
}

/** What the text in the field is about, as the line above it says. */
interface ComposerTarget {
    readonly heading: string;
    readonly text: string;
    readonly cancelLabel: string;
}

/**
 * The reply form at the bottom of a topic. Without a chosen message the reply
 * answers the topic itself; the cards choose one through `replyTo` and `quote`.
 * It rests folded to the field alone and unfolds its bar while in use.
 * A posted message chosen from a card, or the reader's last one on ↑ in the
 * empty field, is edited in its place; a started reply waits until that is over.
 * Each topic keeps its own unsent text, a reply or an edit, as a draft.
 */
@Component({
    selector: 'app-forum-composer',
    imports: [EditorComponent, ForumSendBarComponent, IconButtonComponent, IconComponent],
    templateUrl: './forum-composer.component.html',
    styleUrl: './forum-composer.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    providers: [ForumMessageEditService],
    host: {
        '(focusin)': 'onFocusIn()',
        '(focusout)': 'onFocusOut($event)',
    },
})
export class ForumComposerComponent {
    private readonly forumService = inject(ForumService);
    private readonly document = inject(DOCUMENT);
    private readonly destroyRef = inject(DestroyRef);
    private readonly logger = inject(LoggerService).withContext('ForumComposer');
    private readonly notification = inject(NotificationService);
    private readonly drafts = inject(ForumDraftService);
    private readonly pages = inject(TopicListPagesService);
    private readonly edit = inject(ForumMessageEditService);
    private readonly injector = inject(Injector);

    /** The reply; an edited message has its text in `edit`. */
    private readonly _reply = signal('');
    private readonly _replyTarget = signal<ForumMessage | undefined>(undefined);
    private readonly _sending = signal(false);
    private readonly _error = signal<string | undefined>(undefined);
    private readonly _focused = signal(false);
    private readonly _expanded = signal(false);

    /** The topic the text in the field belongs to. */
    private draftTopicId: number | undefined;
    /** Whether the topic's stored draft has been read; until then an empty field says nothing about it. */
    private readonly draftLoadedSubject = new BehaviorSubject(false);

    private readonly openEditSubject = new Subject<EditRequest>();
    /** The message whose markup is loading. */
    private openingId: number | undefined;

    private readonly field = viewChild.required<string, ElementRef<HTMLElement>>('field', { read: ElementRef });
    private readonly editor = viewChild.required(EditorComponent);

    readonly topicId = input.required<number>();

    /** The reader's last message of the topic, while they may edit it. */
    readonly lastOwnMessage = input<ForumMessage | undefined>(undefined);

    /** An approved message; one held for a moderator is only announced. */
    readonly posted = output<ForumMessage>();

    /** What an edited message became; not approved, it left the topic for a moderator. */
    readonly edited = output<ForumPostedMessage>();

    /** The text in the field. */
    readonly draft = computed(() => (this.edit.message() ? this.edit.text() : this._reply()));
    readonly replyTarget = this._replyTarget.asReadonly();
    readonly sending = this._sending.asReadonly();
    readonly error = this._error.asReadonly();
    readonly expanded = this._expanded.asReadonly();
    readonly canSend = computed(() => !this._sending() && this.draft().trim().length > 0);

    /** Anything the reader has started, or is about to, keeps the bar on screen. */
    protected readonly open = computed(
        () =>
            this._focused() ||
            this._expanded() ||
            this.draft().length > 0 ||
            this.target() !== undefined ||
            this._error() !== undefined,
    );

    protected readonly target = computed<ComposerTarget | undefined>(() => {
        const editing = this.edit.message();
        if (editing) {
            return { heading: 'Редактирование', text: editing.excerpt, cancelLabel: 'Отменить редактирование' };
        }
        const message = this._replyTarget();
        return (
            message && {
                heading: message.author.name,
                text: messageExcerpt(message, this.document),
                cancelLabel: 'Не отвечать на это сообщение',
            }
        );
    });

    protected readonly sendAction = computed(() => (this.edit.message() ? 'Сохранить' : 'Отправить'));

    protected readonly editorExtensions = [
        ...forumEditorExtensions('Сообщение', () => this.send()),
        messageEditKeymap(
            () => this.openLast(),
            () => this.escapeEdit(),
        ),
    ];

    constructor() {
        // The topic page keeps this composer when the reader moves to another topic.
        toObservable(this.topicId)
            .pipe(
                tap(topicId => this.enterTopic(topicId)),
                switchMap(topicId =>
                    forkJoin({ reply: this.drafts.get(topicId), change: this.drafts.getChange(topicId) }),
                ),
                takeUntilDestroyed(),
            )
            .subscribe(({ reply, change }) => this.restoreDraft(reply, change));
        this.openEditSubject
            .pipe(
                switchMap(request => this.openEdit(request)),
                takeUntilDestroyed(),
            )
            .subscribe();
        this.destroyRef.onDestroy(() => this.storeDraft());
    }

    /** Chosen from a card, the answer is written next, so the cursor goes to the field. */
    replyTo(message: ForumMessage): void {
        this.leaveEdit(() => {
            this._replyTarget.set(message);
            this.editor().focus();
        });
    }

    quote(message: ForumMessage): void {
        this.leaveEdit(() => {
            const quoted = quoteForumText(htmlToLines(message.html, this.document));
            this._replyTarget.set(message);
            this.updateDraft(`${quoted}\n\n${this._reply()}`);
            this.editor().focus();
        });
    }

    editMessage(message: ForumMessage): void {
        if (this.edit.message()?.id === message.id) {
            this.editor().focus();
            return;
        }
        this.leaveEdit(() => this.openEditSubject.next({ message, overReply: true }));
    }

    /** The message is deleted: its edit goes with it, and a reply to it becomes one to the topic. */
    forget(messageId: number): void {
        if (this._replyTarget()?.id === messageId) {
            this._replyTarget.set(undefined);
        }
        if (this.edit.message()?.id === messageId) {
            this.edit.discard(this.textTopicId());
            this.closeEdit();
        }
    }

    cancelTarget(): void {
        if (this.edit.message()) {
            this.leaveEdit();
        } else {
            this._replyTarget.set(undefined);
        }
    }

    toggleExpanded(): void {
        this._expanded.update(expanded => !expanded);
    }

    onFocusIn(): void {
        this._focused.set(true);
    }

    /** A press anywhere in the frame but the field itself leaves the focus where it is. */
    protected keepFieldFocus(event: MouseEvent): void {
        const { target } = event;
        if (target instanceof Node && this.field().nativeElement.contains(target)) {
            return;
        }
        event.preventDefault();
    }

    /** Focus moving between the field and the composer's own buttons does not leave it. */
    onFocusOut(event: FocusEvent): void {
        const { currentTarget, relatedTarget } = event;
        if (currentTarget instanceof Node && relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) {
            return;
        }
        this._focused.set(false);
    }

    onDraftChanged(text: string): void {
        // The editor echoes the text this component put into it; only the reader's typing clears the refusal.
        if (text === this.draft()) {
            return;
        }
        this.updateDraft(text);
        this._error.set(undefined);
    }

    send(): void {
        if (!this.canSend()) {
            return;
        }

        const sent: SentText = { topicId: this.topicId(), text: this.draft(), editing: this.edit.message() };
        if (sent.text === sent.editing?.source) {
            this.leaveEdit();
            return;
        }

        this._sending.set(true);
        this._error.set(undefined);
        this.request(sent)
            .pipe(
                finalize(() => this._sending.set(false)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: outcome => this.applyOutcome(outcome, sent),
                // The error toast has already told the reader; the text stays for another try.
                error: (error: unknown) => this.logger.error('Failed to post a message', error),
            });
    }

    private request({ topicId, text, editing }: SentText): Observable<ForumPostOutcome> {
        return editing
            ? this.forumService.editMessage(editing.id, text)
            : this.forumService.reply(topicId, text, this._replyTarget()?.id);
    }

    private applyOutcome(outcome: ForumPostOutcome, sent: SentText): void {
        if (outcome.status === 'rejected') {
            this.applyRefusal(outcome.errors, sent);
        } else if (sent.editing) {
            this.applyEdited(outcome.result, sent, sent.editing);
        } else {
            this.applyPosted(outcome.result, sent);
        }
    }

    /** Whether the field still holds that text: the reader may have moved to another topic, to an edit or back from it. */
    private isStillOpen({ topicId, editing }: SentText): boolean {
        return topicId === this.draftTopicId && editing?.id === this.edit.message()?.id;
    }

    private applyRefusal(errors: ForumPostErrors, sent: SentText): void {
        const { topicId, text, editing } = sent;
        const reason = errors.text ?? errors.other ?? errors.title;
        this.logger.warn('Message refused', { topicId, messageId: editing?.id, errors });
        if (this.isStillOpen(sent)) {
            this._error.set(reason);
            return;
        }

        const because = reason ? ` (${reason})` : '';
        if (editing) {
            this.notification.error(`Правка не сохранена${because}.`);
            return;
        }
        // The text left with the reader as the topic's draft; the store holds it only once it is written.
        const kept = this.drafts.drafts().get(topicId) === text ? ' Текст сохранён в черновике темы.' : '';
        this.notification.error(`Сообщение не отправлено${because}.${kept}`);
    }

    private applyPosted({ message, approved }: ForumPostedMessage, sent: SentText): void {
        const { topicId, text } = sent;
        void this.drafts.discardSent(topicId, text);
        this.logger.info('Reply posted', { topicId, messageId: message.id, approved });
        if (approved) {
            // The list stays beside whichever topic the reader is in by now.
            this.pages.refresh();
        }
        if (topicId !== this.draftTopicId) {
            return;
        }
        // What the reader wrote while the reply was on its way exists nowhere else.
        if (this._reply() === text) {
            this.clearReply();
        }
        if (approved) {
            this.posted.emit(message);
        } else {
            this.announceModeration();
        }
    }

    private applyEdited(result: ForumPostedMessage, sent: SentText, editing: EditedMessage): void {
        const { topicId, text } = sent;
        const { message, approved } = result;
        const wasOpen = this.isStillOpen(sent);
        this.edit.settle(topicId, editing, text, message);
        if (wasOpen && !this.edit.message()) {
            this._expanded.set(false);
        }
        this.logger.info('Message edited', { topicId, messageId: message.id, approved });
        this.pages.refresh();
        this.edited.emit(result);
        if (!approved) {
            this.announceModeration();
        }
    }

    private announceModeration(): void {
        this.notification.info('Сообщение отправлено на модерацию и появится после проверки.');
    }

    /** Whether nothing in the field is written, answered or edited. */
    private isFieldFree(): boolean {
        return this.draft() === '' && this.target() === undefined;
    }

    private openLast(): boolean {
        const message = this.lastOwnMessage();
        if (!message || !this.isFieldFree()) {
            return false;
        }
        // The key repeats while it is held down.
        if (this.openingId !== message.id) {
            this.openEditSubject.next({ message, overReply: false });
        }
        return true;
    }

    private openEdit({ message, overReply }: EditRequest): Observable<unknown> {
        const topicId = this.topicId();
        this.openingId = message.id;

        return forkJoin({
            loaded: this.edit.load(topicId, message),
            draftLoaded: this.draftLoadedSubject.pipe(first(Boolean)),
        }).pipe(
            // The field may have been taken by a reply or by another topic while the markup was loading.
            filter(() => topicId === this.draftTopicId && (overReply ? !this.edit.message() : this.isFieldFree())),
            tap(({ loaded }) => {
                this.edit.start(loaded);
                this._error.set(undefined);
                afterNextRender(
                    () => {
                        this.editor().moveCursorToEnd();
                        this.editor().focus();
                    },
                    { injector: this.injector },
                );
            }),
            catchError((error: unknown) => {
                // The time to edit has run out, or somebody has replied to the topic: an answer, not a fault.
                const refused = error instanceof HttpErrorResponse && error.status === FORBIDDEN_STATUS;
                this.logger[refused ? 'info' : 'error']('Failed to open a message for editing', error);
                return EMPTY;
            }),
            finalize(() => (this.openingId = undefined)),
        );
    }

    private escapeEdit(): boolean {
        if (!this.edit.message()) {
            return false;
        }
        this.leaveEdit();
        return true;
    }

    /** Goes on with `next` once the field holds no edit. */
    private leaveEdit(next?: () => void): void {
        if (!this.edit.message()) {
            next?.();
            return;
        }

        this.edit
            .leave(this.textTopicId())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
                this.closeEdit();
                next?.();
            });
    }

    private closeEdit(): void {
        this._error.set(undefined);
        this._expanded.set(false);
    }

    private enterTopic(topicId: number): void {
        if (this.draftTopicId !== undefined) {
            this.storeDraft();
            this.edit.stop();
            this.clearReply();
            this._error.set(undefined);
        }
        this.draftTopicId = topicId;
        this.draftLoadedSubject.next(false);
    }

    /** What the reader typed while the drafts were loading wins over them; a change it covers comes back once its message is opened. */
    private restoreDraft(reply: string | undefined, change: ForumMessageChange | undefined): void {
        const untouched = this.isFieldFree();
        if (reply !== undefined && this._reply() === '') {
            this._reply.set(reply);
            this.logger.info('Draft restored', { topicId: this.draftTopicId, length: reply.length });
        }
        if (change && untouched) {
            this.edit.resume(change);
        }
        // Last, so that a ↑ pressed meanwhile finds the field as the drafts left it.
        this.draftLoadedSubject.next(true);
    }

    private storeDraft(): void {
        const topicId = this.draftTopicId;
        const reply = this._reply();
        if (topicId === undefined) {
            return;
        }
        this.edit.store(topicId);
        if (this.draftLoadedSubject.value || reply !== '') {
            void this.drafts.save(topicId, reply);
        }
    }

    /** The topic the field's text belongs to: right after the reader moves on, still the one they left. */
    private textTopicId(): number {
        return this.draftTopicId ?? this.topicId();
    }

    private updateDraft(text: string): void {
        const topicId = this.textTopicId();
        if (this.edit.message()) {
            this.edit.type(topicId, text);
        } else {
            this._reply.set(text);
            this.drafts.edit(topicId, text);
        }
    }

    private clearReply(): void {
        this._reply.set('');
        this._replyTarget.set(undefined);
        if (!this.edit.message()) {
            this._expanded.set(false);
        }
    }
}
