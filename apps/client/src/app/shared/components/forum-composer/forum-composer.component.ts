import { ForumDraftService } from '../../../services/forum/forum-draft.service';
import { ForumService } from '../../../services/forum/forum.service';
import { forumEditorExtensions } from '../../helpers/forum-editor-extensions';
import { quoteForumText } from '../../helpers/forum-quote';
import { htmlToLines } from '../../helpers/html-to-text';
import { messageExcerpt } from '../../helpers/message-excerpt';
import { TopicListPagesService } from '../../services/topic-list-pages/topic-list-pages.service';
import { ForumSendBarComponent } from '../forum-send-bar/forum-send-bar.component';
import { DOCUMENT } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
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
import { ForumMessage, ForumPostedMessage, ForumPostOutcome } from '@drevo-web/shared';
import { IconComponent } from '@drevo-web/ui/icon';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { from } from 'rxjs';
import { finalize, switchMap, tap } from 'rxjs/operators';

/**
 * The reply form at the bottom of a topic. Without a chosen message the reply
 * answers the topic itself; the cards choose one through `replyTo` and `quote`.
 * It rests folded to the field alone and unfolds its bar while in use.
 * Each topic keeps its own unsent text as a draft.
 */
@Component({
    selector: 'app-forum-composer',
    imports: [EditorComponent, ForumSendBarComponent, IconButtonComponent, IconComponent],
    templateUrl: './forum-composer.component.html',
    styleUrl: './forum-composer.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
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

    private readonly _draft = signal('');
    private readonly _replyTarget = signal<ForumMessage | undefined>(undefined);
    private readonly _sending = signal(false);
    private readonly _error = signal<string | undefined>(undefined);
    private readonly _focused = signal(false);
    private readonly _expanded = signal(false);

    /** The topic the text in the field belongs to. */
    private draftTopicId: number | undefined;
    /** Whether the topic's stored draft has been read; until then an empty field says nothing about it. */
    private draftLoaded = false;

    private readonly field = viewChild.required<string, ElementRef<HTMLElement>>('field', { read: ElementRef });
    private readonly editor = viewChild.required(EditorComponent);

    readonly topicId = input.required<number>();

    /** An approved message; one held for a moderator is only announced. */
    readonly posted = output<ForumMessage>();

    readonly draft = this._draft.asReadonly();
    readonly replyTarget = this._replyTarget.asReadonly();
    readonly sending = this._sending.asReadonly();
    readonly error = this._error.asReadonly();
    readonly expanded = this._expanded.asReadonly();
    readonly canSend = computed(() => !this._sending() && this._draft().trim().length > 0);

    /** Anything the reader has started, or is about to, keeps the bar on screen. */
    protected readonly open = computed(
        () =>
            this._focused() ||
            this._expanded() ||
            this._draft().length > 0 ||
            this._replyTarget() !== undefined ||
            this._error() !== undefined,
    );

    protected readonly replyExcerpt = computed(() => {
        const target = this._replyTarget();
        return target ? messageExcerpt(target, this.document) : undefined;
    });

    protected readonly editorExtensions = forumEditorExtensions('Сообщение', () => this.send());

    constructor() {
        // The topic page keeps this composer when the reader moves to another topic.
        toObservable(this.topicId)
            .pipe(
                tap(topicId => this.enterTopic(topicId)),
                switchMap(topicId => from(this.drafts.get(topicId))),
                takeUntilDestroyed(),
            )
            .subscribe(draft => this.restoreDraft(draft));
        this.destroyRef.onDestroy(() => this.storeDraft());
    }

    /** Chosen from a card, the answer is written next, so the cursor goes to the field. */
    replyTo(message: ForumMessage): void {
        this._replyTarget.set(message);
        this.editor().focus();
    }

    quote(message: ForumMessage): void {
        const quoted = quoteForumText(htmlToLines(message.html, this.document));
        this._replyTarget.set(message);
        this.updateDraft(`${quoted}\n\n${this._draft()}`);
        this.editor().focus();
    }

    cancelReply(): void {
        this._replyTarget.set(undefined);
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
        if (text === this._draft()) {
            return;
        }
        this.updateDraft(text);
        this._error.set(undefined);
    }

    send(): void {
        if (!this.canSend()) {
            return;
        }

        const topicId = this.topicId();
        const text = this._draft();
        const parentId = this._replyTarget()?.id;
        this._sending.set(true);
        this._error.set(undefined);
        this.forumService
            .reply(topicId, text, parentId)
            .pipe(
                finalize(() => this._sending.set(false)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: outcome => this.applyOutcome(outcome, topicId, text),
                // The error toast has already told the reader; the text stays for another try.
                error: (error: unknown) => this.logger.error('Failed to post a reply', error),
            });
    }

    private applyOutcome(outcome: ForumPostOutcome<ForumPostedMessage>, topicId: number, sentText: string): void {
        // The reader may have moved to another topic meanwhile: its field and feed are not this reply's.
        const stillHere = topicId === this.draftTopicId;

        if (outcome.status === 'rejected') {
            const { text, other, title } = outcome.errors;
            const reason = text ?? other ?? title;
            this.logger.warn('Reply refused', { topicId, errors: outcome.errors });
            if (stillHere) {
                this._error.set(reason);
            } else {
                // The text left with the reader as the topic's draft; the store holds it only once it is written.
                const because = reason ? ` (${reason})` : '';
                const kept = this.drafts.drafts().get(topicId) === sentText ? ' Текст сохранён в черновике темы.' : '';
                this.notification.error(`Сообщение не отправлено${because}.${kept}`);
            }
            return;
        }

        const { message, approved } = outcome.result;
        void this.drafts.discardSent(topicId, sentText);
        this.logger.info('Reply posted', { topicId, messageId: message.id, approved });
        if (approved) {
            // The list stays beside whichever topic the reader is in by now.
            this.pages.refresh();
        }
        if (!stillHere) {
            return;
        }
        // What the reader wrote while the reply was on its way exists nowhere else.
        if (this._draft() === sentText) {
            this.clear();
        }
        if (approved) {
            this.posted.emit(message);
        } else {
            this.notification.info('Сообщение отправлено на модерацию и появится после проверки.');
        }
    }

    private enterTopic(topicId: number): void {
        if (this.draftTopicId !== undefined) {
            this.storeDraft();
            this.clear();
            this._error.set(undefined);
        }
        this.draftTopicId = topicId;
        this.draftLoaded = false;
    }

    /** What the reader typed while the draft was loading wins over it. */
    private restoreDraft(draft: string | undefined): void {
        this.draftLoaded = true;
        if (draft !== undefined && this._draft() === '') {
            this._draft.set(draft);
            this.logger.info('Draft restored', { topicId: this.draftTopicId, length: draft.length });
        }
    }

    private storeDraft(): void {
        const topicId = this.draftTopicId;
        const text = this._draft();
        if (topicId === undefined || (!this.draftLoaded && text === '')) {
            return;
        }
        void this.drafts.save(topicId, text);
    }

    private updateDraft(text: string): void {
        this._draft.set(text);
        if (this.draftTopicId !== undefined) {
            this.drafts.edit(this.draftTopicId, text);
        }
    }

    private clear(): void {
        this._draft.set('');
        this._replyTarget.set(undefined);
        this._expanded.set(false);
    }
}
