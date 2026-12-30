import { ForumComposerComponent } from './forum-composer.component';
import { ForumDraftService, ForumMessageChange } from '../../../services/forum/forum-draft.service';
import { mockForumDraftProvider } from '../../../services/forum/forum-draft.testing';
import { ForumPostingService } from '../../../services/forum/forum-posting.service';
import { ForumService } from '../../../services/forum/forum.service';
import { runScopeHandlers, EditorView } from '@codemirror/view';
import { HttpErrorResponse } from '@angular/common/http';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { EditorComponent } from '@drevo-web/editor';
import { ForumMessage, ForumPostedMessage, ForumPostOutcome } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { firstValueFrom, NEVER, Observable, of, Subject, throwError } from 'rxjs';

function createMessage(overrides: Partial<ForumMessage> = {}): ForumMessage {
    return {
        id: 7,
        parentId: undefined,
        author: { id: 7, name: 'Иванов И.И.' },
        createdAt: new Date('2025-03-15T10:00:00Z'),
        html: '<p>Первая строка</p><p>Вторая</p>',
        editable: true,
        ...overrides,
    };
}

function posted(approved: boolean, message = createMessage({ id: 100 })): Observable<ForumPostOutcome> {
    return of({ status: 'posted', result: { topicId: 42, message, approved } });
}

describe('ForumComposerComponent', () => {
    let spectator: Spectator<ForumComposerComponent>;
    let forumService: jest.Mocked<ForumService>;
    let drafts: jest.Mocked<ForumDraftService>;

    const createComponent = createComponentFactory({
        component: ForumComposerComponent,
        providers: [
            mockLoggerProvider(),
            mockProvider(ForumService),
            mockProvider(NotificationService),
            mockProvider(ConfirmationService),
            mockForumDraftProvider(),
        ],
    });

    const type = (text: string): void => {
        spectator.triggerEventHandler(EditorComponent, 'contentChanged', text);
    };
    const sendButton = (): HTMLButtonElement | null => spectator.query('[data-testid="forum-send"]');
    const actions = (): Element | null => spectator.query('[data-testid="composer-actions"]');
    const editorHost = (): Element => spectator.query('[data-testid="composer-editor"]') as Element;
    const focusField = (): void => {
        editorHost().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        spectator.detectChanges();
    };
    /** Focus leaving the field for `to`; nothing at all when the reader clicked away from the page's controls. */
    const blurField = (to: Element | null = null): void => {
        editorHost().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }));
        spectator.detectChanges();
    };

    const content = (): string | undefined => spectator.query(EditorComponent)?.content();

    beforeEach(() => {
        spectator = createComponent({ props: { topicId: 42 } });
        forumService = spectator.inject(ForumService);
        drafts = spectator.inject(ForumDraftService);
    });

    it('writes in the wiki editor, grown to its text and without the toolbar or frame', () => {
        const editor = spectator.query(EditorComponent);

        expect(editor?.autoHeight()).toBe(true);
        expect(editor?.showToolbar()).toBe(false);
        expect(editor?.frameless()).toBe(true);
    });

    it('offers nothing to send until there is text', () => {
        focusField();
        expect(sendButton()).toBeDisabled();

        type('   ');
        expect(sendButton()).toBeDisabled();

        type('Ответ');
        expect(sendButton()).not.toBeDisabled();
    });

    describe('folding', () => {
        it('starts folded to the field alone', () => {
            expect(spectator.query('[data-testid="composer-editor"]')).toExist();
            expect(actions()).toBeNull();
        });

        it('marks where sending goes with an arrow that is a picture, not a control', () => {
            const arrow = spectator.query('[data-testid="composer-folded-send"]');

            expect(arrow).toExist();
            expect(arrow).toHaveAttribute('aria-hidden', 'true');
            expect(arrow?.closest('button')).toBeNull();
        });

        it('trades the arrow for the bar once unfolded', () => {
            focusField();

            expect(spectator.query('[data-testid="composer-folded-send"]')).toBeNull();
        });

        it('unfolds the bar once the field takes focus', () => {
            focusField();

            expect(actions()).toExist();
        });

        it('folds back when focus leaves an empty field', () => {
            focusField();

            blurField();

            expect(actions()).toBeNull();
        });

        it('stays unfolded while focus moves to its own controls', () => {
            focusField();

            blurField(sendButton());

            expect(actions()).toExist();
        });

        it('keeps focus in the field when its bar is pressed, where Safari would drop it', () => {
            focusField();
            const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

            actions()?.dispatchEvent(press);

            expect(press.defaultPrevented).toBe(true);
        });

        it('keeps focus in the field when the reply is cancelled, where Safari would drop it', () => {
            spectator.component.replyTo(createMessage());
            focusField();
            const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

            spectator.query('[data-testid="composer-target-cancel"]')?.dispatchEvent(press);

            expect(press.defaultPrevented).toBe(true);
        });

        it('leaves a press in the field to the field', () => {
            focusField();
            const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

            editorHost().dispatchEvent(press);

            expect(press.defaultPrevented).toBe(false);
        });

        it('stays unfolded while the field holds text', () => {
            focusField();
            type('Ответ');

            blurField();

            expect(actions()).toExist();
        });

        it('stays unfolded while it answers a message', () => {
            spectator.component.replyTo(createMessage());
            spectator.detectChanges();

            expect(actions()).toExist();
        });
    });

    describe('expanding', () => {
        const expandButton = (): HTMLButtonElement | null => spectator.query('[data-testid="composer-expand"]');

        beforeEach(() => focusField());

        it('grows the field with its text until the reader expands it', () => {
            expect(spectator.query(EditorComponent)?.autoHeight()).toBe(true);
            expect(expandButton()).toHaveAttribute('aria-label', 'Развернуть');
        });

        it('gives the field a fixed tall height when expanded, and back', () => {
            spectator.click(expandButton() as HTMLElement);

            expect(spectator.query(EditorComponent)?.autoHeight()).toBe(false);
            expect(expandButton()).toHaveAttribute('aria-label', 'Свернуть');

            spectator.click(expandButton() as HTMLElement);

            expect(spectator.query(EditorComponent)?.autoHeight()).toBe(true);
        });

        it('stays unfolded while expanded, even with the field empty and out of focus', () => {
            spectator.click(expandButton() as HTMLElement);

            blurField();

            expect(actions()).toExist();
        });

        it('shrinks back once the message is sent', () => {
            forumService.reply.mockReturnValue(posted(true));
            spectator.click(expandButton() as HTMLElement);
            type('Ответ');

            spectator.click(sendButton() as HTMLElement);

            expect(spectator.query(EditorComponent)?.autoHeight()).toBe(true);
        });
    });

    it('answers the topic itself when no message is chosen', () => {
        forumService.reply.mockReturnValue(posted(true));
        type('Ответ');

        spectator.click(sendButton() as HTMLElement);

        expect(forumService.reply).toHaveBeenCalledWith(42, 'Ответ', undefined);
    });

    describe('in reply to a message', () => {
        beforeEach(() => {
            spectator.component.replyTo(createMessage());
            spectator.detectChanges();
        });

        it('names the message above the field', () => {
            expect(spectator.query('[data-testid="composer-target-heading"]')).toHaveText('Иванов И.И.');
            expect(spectator.query('[data-testid="composer-target-text"]')).toHaveText('Первая строка Вторая');
        });

        it('shows the words of its author, not the ones the message quotes', () => {
            spectator.component.replyTo(
                createMessage({ html: '<blockquote class="quote">Чужие слова</blockquote>\n<p>Свои слова</p>' }),
            );
            spectator.detectChanges();

            expect(spectator.query('[data-testid="composer-target-text"]')).toHaveExactTrimmedText('Свои слова');
        });

        it('sends the reply to that message', () => {
            forumService.reply.mockReturnValue(posted(true));
            type('Ответ');

            spectator.click(sendButton() as HTMLElement);

            expect(forumService.reply).toHaveBeenCalledWith(42, 'Ответ', 7);
        });

        it('goes back to the topic itself when the reply is cancelled', () => {
            forumService.reply.mockReturnValue(posted(true));
            type('Ответ');

            spectator.click('[data-testid="composer-target-cancel"]');
            spectator.click(sendButton() as HTMLElement);

            expect(spectator.query('[data-testid="composer-target"]')).toBeNull();
            expect(forumService.reply).toHaveBeenCalledWith(42, 'Ответ', undefined);
        });
    });

    it('puts the cursor in the field once a message is chosen to answer or quote', () => {
        const focus = jest.spyOn(spectator.query(EditorComponent) as EditorComponent, 'focus');

        spectator.component.replyTo(createMessage());
        spectator.component.quote(createMessage());

        expect(focus).toHaveBeenCalledTimes(2);
    });

    it('quotes a message: answers it and puts its text into the field as quoted lines', () => {
        type('Уже написано');

        spectator.component.quote(createMessage());
        spectator.detectChanges();

        expect(spectator.query('[data-testid="composer-target-heading"]')).toHaveText('Иванов И.И.');
        expect(spectator.query(EditorComponent)?.content()).toBe('> Первая строка\n> Вторая\n\nУже написано');
    });

    it('quotes a message that quotes another one level deeper, and drops what that one quoted', () => {
        spectator.component.quote(
            createMessage({
                html:
                    '<blockquote class="quote"><blockquote class="quote">давнее</blockquote>' +
                    'цитата\nещё строка</blockquote>\n<p>Ответ</p>',
            }),
        );
        spectator.detectChanges();

        expect(spectator.query(EditorComponent)?.content()).toBe('> > цитата\n> > ещё строка\n> Ответ\n\n');
    });

    it('hands an approved message on and starts over', () => {
        const message = createMessage({ id: 100 });
        forumService.reply.mockReturnValue(posted(true, message));
        const sent: ForumMessage[] = [];
        spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
        spectator.component.replyTo(createMessage());
        type('Ответ');

        spectator.click(sendButton() as HTMLElement);

        expect(sent).toEqual([message]);
        expect(spectator.query(EditorComponent)?.content()).toBe('');
        expect(spectator.query('[data-testid="composer-target"]')).toBeNull();
    });

    it('says a message waits for a moderator instead of handing it on', () => {
        forumService.reply.mockReturnValue(posted(false));
        const sent: ForumMessage[] = [];
        spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
        type('Ответ');

        spectator.click(sendButton() as HTMLElement);

        expect(sent).toEqual([]);
        expect(spectator.inject(NotificationService).info).toHaveBeenCalledWith(
            'Сообщение отправлено на модерацию и появится после проверки.',
        );
        expect(spectator.query(EditorComponent)?.content()).toBe('');
    });

    it('shows why the forum refused the message and keeps the text', () => {
        forumService.reply.mockReturnValue(
            of({
                status: 'rejected',
                errors: { title: undefined, text: 'Излишнее цитирование!', other: undefined },
            }),
        );
        type('> цитата');

        spectator.click(sendButton() as HTMLElement);

        expect(spectator.query('[data-testid="composer-error"]')).toHaveText('Излишнее цитирование!');
        expect(spectator.query(EditorComponent)?.content()).toBe('> цитата');
    });

    it('drops the refusal once the reader edits the text', () => {
        forumService.reply.mockReturnValue(
            of({ status: 'rejected', errors: { title: undefined, text: 'Слишком коротко', other: undefined } }),
        );
        type('А');
        spectator.click(sendButton() as HTMLElement);

        type('А теперь подробнее');

        expect(spectator.query('[data-testid="composer-error"]')).toBeNull();
    });

    it('lets the reader send again after a failure', () => {
        forumService.reply.mockReturnValue(throwError(() => new Error('offline')));
        type('Ответ');

        spectator.click(sendButton() as HTMLElement);

        expect(sendButton()).not.toBeDisabled();
        expect(spectator.query(EditorComponent)?.content()).toBe('Ответ');
    });

    it('sends once while a message is on its way', () => {
        forumService.reply.mockReturnValue(NEVER);
        type('Ответ');

        spectator.click(sendButton() as HTMLElement);
        spectator.component.send();

        expect(forumService.reply).toHaveBeenCalledTimes(1);
    });

    describe('drafts', () => {
        /** The topic a reader opens next, with the draft it holds. */
        const openTopic = async (topicId: number, draft?: string): Promise<void> => {
            drafts.get.mockResolvedValue(draft);
            spectator.setInput('topicId', topicId);
            await spectator.fixture.whenStable();
            spectator.detectChanges();
        };

        it('brings back the draft the reader left in the topic', async () => {
            await openTopic(43, 'Начатый ответ');

            expect(drafts.get).toHaveBeenCalledWith(43);
            expect(content()).toBe('Начатый ответ');
        });

        it('hands what the reader types to the draft store', async () => {
            await spectator.fixture.whenStable();

            type('Ответ');

            expect(drafts.edit).toHaveBeenCalledWith(42, 'Ответ');
        });

        it('hands a quote to the draft store as well', async () => {
            await spectator.fixture.whenStable();

            spectator.component.quote(createMessage({ html: '<p>цитата</p>' }));

            expect(drafts.edit).toHaveBeenCalledWith(42, '> цитата\n\n');
        });

        it('counts what is typed while the reader is moving on to the topic they are leaving', async () => {
            await spectator.fixture.whenStable();
            spectator.fixture.componentRef.setInput('topicId', 43);

            type('Ответ');

            expect(drafts.edit).toHaveBeenCalledWith(42, 'Ответ');
        });

        it('keeps the text of the topic left behind and starts the next one afresh', async () => {
            await spectator.fixture.whenStable();
            spectator.component.replyTo(createMessage());
            type('Ответ');

            await openTopic(43);

            expect(drafts.save).toHaveBeenCalledWith(42, 'Ответ');
            expect(content()).toBe('');
            expect(spectator.query('[data-testid="composer-target"]')).toBeNull();
        });

        it('stores the text when the composer goes away', async () => {
            await spectator.fixture.whenStable();
            type('Ответ');

            spectator.fixture.destroy();

            expect(drafts.save).toHaveBeenCalledWith(42, 'Ответ');
        });

        it('leaves the stored draft alone when the composer goes before it is read', async () => {
            await spectator.fixture.whenStable();
            drafts.get.mockReturnValue(new Promise<never>(() => undefined));
            spectator.setInput('topicId', 43);
            spectator.detectChanges();

            spectator.fixture.destroy();

            expect(drafts.save).not.toHaveBeenCalledWith(43, expect.anything());
        });

        it('keeps what the reader typed while the draft was loading', async () => {
            let resolve: ((text: string) => void) | undefined;
            drafts.get.mockReturnValue(new Promise<string>(done => (resolve = done)));
            spectator.setInput('topicId', 43);
            spectator.detectChanges();
            type('Новое');

            resolve?.('Старое');
            await spectator.fixture.whenStable();
            spectator.detectChanges();

            expect(content()).toBe('Новое');
        });

        it('discards the draft once the message is posted', async () => {
            await spectator.fixture.whenStable();
            forumService.reply.mockReturnValue(posted(true));
            type('Ответ');

            spectator.click(sendButton() as HTMLElement);

            expect(drafts.discardSent).toHaveBeenCalledWith(42, 'Ответ');
            expect(content()).toBe('');
        });

        it('keeps what the reader wrote while the message was on its way', async () => {
            await spectator.fixture.whenStable();
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            const sent: ForumMessage[] = [];
            spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
            spectator.component.replyTo(createMessage());
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);
            type('Ответ. P.S.');

            const message = createMessage({ id: 100 });
            outcome.next({ status: 'posted', result: { topicId: 42, message, approved: true } });
            spectator.detectChanges();

            expect(sent).toEqual([message]);
            expect(drafts.discardSent).toHaveBeenCalledWith(42, 'Ответ');
            expect(content()).toBe('Ответ. P.S.');
            expect(spectator.query('[data-testid="composer-target"]')).not.toBeNull();
        });

        it('tells about a refusal that comes after the reader moved on, leaving the next topic alone', async () => {
            await spectator.fixture.whenStable();
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);
            await openTopic(43, 'Другой ответ');

            outcome.next({
                status: 'rejected',
                errors: { title: undefined, text: 'Излишнее цитирование!', other: undefined },
            });
            spectator.detectChanges();

            expect(spectator.query('[data-testid="composer-error"]')).toBeNull();
            expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                'Сообщение не отправлено (Излишнее цитирование!). Текст сохранён в черновике темы.',
            );
            expect(drafts.save).not.toHaveBeenCalledWith(42, '');
            expect(content()).toBe('Другой ответ');
        });

        it('promises no draft for a refused reply when the draft could not be stored', async () => {
            await spectator.fixture.whenStable();
            drafts.save.mockResolvedValue(undefined);
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);
            await openTopic(43);

            outcome.next({
                status: 'rejected',
                errors: { title: undefined, text: 'Слишком коротко', other: undefined },
            });

            expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                'Сообщение не отправлено (Слишком коротко).',
            );
        });

        it('promises no draft for a refused reply when only an older draft of the topic is stored', async () => {
            await spectator.fixture.whenStable();
            await drafts.save(42, 'Старый черновик');
            drafts.save.mockResolvedValue(undefined);
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);
            await openTopic(43);

            outcome.next({
                status: 'rejected',
                errors: { title: undefined, text: 'Слишком коротко', other: undefined },
            });

            expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                'Сообщение не отправлено (Слишком коротко).',
            );
        });

        it('leaves the next topic alone when a message posts after the reader moved on', async () => {
            await spectator.fixture.whenStable();
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            const sent: ForumMessage[] = [];
            spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);
            await openTopic(43, 'Другой ответ');

            outcome.next({
                status: 'posted',
                result: { topicId: 42, message: createMessage({ id: 100 }), approved: true },
            });
            spectator.detectChanges();

            expect(drafts.discardSent).toHaveBeenCalledWith(42, 'Ответ');
            expect(sent).toEqual([]);
            expect(content()).toBe('Другой ответ');
        });

        it('lets the reader write in the next topic while a message is on its way', async () => {
            forumService.reply.mockReturnValue(NEVER);
            type('Ответ');
            spectator.click(sendButton() as HTMLElement);

            await openTopic(43, 'Другой ответ');

            expect(sendButton()).not.toBeDisabled();
        });

        describe('when the topic is closed while a message is on its way', () => {
            let outcome: Subject<ForumPostOutcome>;

            beforeEach(async () => {
                await spectator.fixture.whenStable();
                outcome = new Subject();
                forumService.reply.mockReturnValue(outcome);
                type('Ответ');
                spectator.click(sendButton() as HTMLElement);
                spectator.fixture.destroy();
            });

            it('sees the message through and drops its draft', () => {
                expect(outcome.observed).toBe(true);

                outcome.next({ status: 'posted', result: { topicId: 42, message: createMessage(), approved: true } });

                expect(drafts.discardSent).toHaveBeenCalledWith(42, 'Ответ');
            });

            it('tells about a refusal', () => {
                outcome.next({
                    status: 'rejected',
                    errors: { title: undefined, text: 'Излишнее цитирование!', other: undefined },
                });

                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                    'Сообщение не отправлено (Излишнее цитирование!). Текст сохранён в черновике темы.',
                );
            });
        });

        it('does not bring back a text posted while the draft was being read', async () => {
            const readBefore = new Subject<string>();
            drafts.get.mockReturnValueOnce(firstValueFrom(readBefore));
            drafts.get.mockResolvedValue(undefined);
            spectator.setInput('topicId', 43);
            spectator.detectChanges();
            forumService.reply.mockReturnValue(
                of({ status: 'posted', result: { topicId: 43, message: createMessage(), approved: true } }),
            );

            spectator.inject(ForumPostingService).reply(43, 'Ответ', undefined).subscribe();
            readBefore.next('Ответ');
            await spectator.fixture.whenStable();
            spectator.detectChanges();

            expect(content()).toBe('');
        });

        /** Sent before the topic was closed and opened again, which brought the text back as a draft. */
        it('holds a text that is already on its way, and lets go of it once it is posted', async () => {
            const outcome = new Subject<ForumPostOutcome>();
            forumService.reply.mockReturnValue(outcome);
            const message = createMessage({ id: 100 });
            const sent: ForumMessage[] = [];
            spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
            await openTopic(43, 'Ответ');

            spectator.inject(ForumPostingService).reply(43, 'Ответ', undefined).subscribe();
            spectator.detectChanges();
            expect(sendButton()).toBeDisabled();

            outcome.next({ status: 'posted', result: { topicId: 43, message, approved: true } });
            outcome.complete();
            spectator.detectChanges();

            expect(content()).toBe('');
            expect(sent).toEqual([message]);
        });
    });

    describe('editing a posted message', () => {
        const OWN = createMessage({ id: 100, html: '<p>Было</p>' });
        const CHANGE: ForumMessageChange = { topicId: 42, messageId: 100, excerpt: 'Было', text: 'Стало' };

        let edited: ForumPostedMessage[];
        let confirmation: jest.Mocked<ConfirmationService>;

        const editorView = (): EditorView => EditorView.findFromDOM(editorHost() as HTMLElement) as EditorView;
        const press = (key: string): boolean => {
            const handled = runScopeHandlers(editorView(), new KeyboardEvent('keydown', { key }), 'editor');
            spectator.detectChanges();
            return handled;
        };
        const settle = async (): Promise<void> => {
            await spectator.fixture.whenStable();
            spectator.detectChanges();
        };
        const heading = (): string | undefined =>
            spectator.query('[data-testid="composer-target-heading"]')?.textContent?.trim();
        const typeText = (text: string): void => {
            type(text);
            spectator.detectChanges();
        };
        const openTopic = (topicId: number): Promise<void> => {
            spectator.setInput('topicId', topicId);
            return settle();
        };
        /** ↑ in the empty field, with the message's markup loaded. */
        const openLast = async (): Promise<void> => {
            press('ArrowUp');
            await settle();
        };
        const save = (): void => spectator.click(sendButton() as HTMLElement);

        beforeEach(async () => {
            forumService.getMessageSource.mockReturnValue(of('Было'));
            confirmation = spectator.inject(ConfirmationService);
            edited = [];
            spectator.output<ForumPostedMessage>('edited').subscribe(value => edited.push(value));
            spectator.setInput('lastOwnMessage', OWN);
            await settle();
        });

        describe('on ↑ in the empty field', () => {
            it('opens the markup of the reader’s last message, the cursor after it', async () => {
                await openLast();

                expect(forumService.getMessageSource).toHaveBeenCalledWith(100);
                expect(content()).toBe('Было');
                expect(editorView().state.selection.main.head).toBe(4);
            });

            it('says that a message is being edited, and which one', async () => {
                await openLast();

                expect(heading()).toBe('Редактирование');
                expect(spectator.query('[data-testid="composer-target-text"]')).toHaveText('Было');
                expect(sendButton()).toHaveText('Сохранить');
            });

            it('asks for the markup once while the key is held down', async () => {
                forumService.getMessageSource.mockReturnValue(NEVER);

                press('ArrowUp');
                await settle();
                press('ArrowUp');

                expect(forumService.getMessageSource).toHaveBeenCalledTimes(1);
            });

            it('does nothing without a message the reader may edit', () => {
                spectator.setInput('lastOwnMessage', undefined);

                press('ArrowUp');

                expect(forumService.getMessageSource).not.toHaveBeenCalled();
            });

            it('does nothing while the field holds text', () => {
                typeText('Ответ');

                press('ArrowUp');

                expect(forumService.getMessageSource).not.toHaveBeenCalled();
            });

            it('does nothing while the reader answers a message', () => {
                spectator.component.replyTo(createMessage());

                press('ArrowUp');

                expect(forumService.getMessageSource).not.toHaveBeenCalled();
            });

            describe('pressed before the unsent text of the topic is read', () => {
                let read: (reply: string | undefined) => void;

                beforeEach(() => {
                    drafts.get.mockReturnValue(new Promise(resolve => (read = resolve)));
                    spectator.setInput('topicId', 43);
                    spectator.detectChanges();
                    press('ArrowUp');
                });

                it('opens the message once there turns out to be none', async () => {
                    await settle();
                    expect(heading()).toBeUndefined();

                    read(undefined);
                    await settle();

                    expect(content()).toBe('Было');
                    expect(heading()).toBe('Редактирование');
                });

                it('gives way to an unsent reply', async () => {
                    read('Начатый ответ');
                    await settle();

                    expect(content()).toBe('Начатый ответ');
                    expect(heading()).toBeUndefined();
                });
            });

            it('leaves the field to what the reader typed while the markup was loading', async () => {
                const source = new Subject<string>();
                forumService.getMessageSource.mockReturnValue(source);
                press('ArrowUp');
                typeText('Новый ответ');

                source.next('Было');
                source.complete();
                await settle();

                expect(content()).toBe('Новый ответ');
                expect(heading()).toBeUndefined();
            });

            it('drops the markup that comes after the reader moved to another topic', async () => {
                const source = new Subject<string>();
                forumService.getMessageSource.mockReturnValue(source);
                press('ArrowUp');
                await openTopic(43);

                source.next('Было');
                source.complete();
                await settle();

                expect(content()).toBe('');
                expect(heading()).toBeUndefined();
            });

            it('still hands on a reply sent while the markup was loading', async () => {
                const source = new Subject<string>();
                const outcome = new Subject<ForumPostOutcome>();
                forumService.getMessageSource.mockReturnValue(source);
                forumService.reply.mockReturnValue(outcome);
                const sent: ForumMessage[] = [];
                spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
                press('ArrowUp');
                typeText('Ответ');
                save();
                typeText('');

                source.next('Было');
                source.complete();
                await settle();
                outcome.next({ status: 'posted', result: { topicId: 42, message: OWN, approved: true } });

                expect(sent).toEqual([OWN]);
            });

            it.each([
                ['info', 403],
                ['error', 500],
            ] as const)('logs as %s that the forum answered %i instead of the markup', async (level, status) => {
                const failure = new HttpErrorResponse({ status });
                forumService.getMessageSource.mockReturnValue(throwError(() => failure));

                await openLast();

                expect(spectator.inject(LoggerService).withContext('')[level]).toHaveBeenCalledWith(
                    expect.any(String),
                    failure,
                );
            });

            it('can be tried again after the markup failed to load', async () => {
                forumService.getMessageSource.mockReturnValue(throwError(() => new Error('offline')));
                await openLast();
                expect(heading()).toBeUndefined();

                forumService.getMessageSource.mockReturnValue(of('Было'));
                await openLast();

                expect(content()).toBe('Было');
            });
        });

        describe('saving', () => {
            beforeEach(() => openLast());

            it('sends the text as an edit and hands on what the message became', () => {
                const message = { ...OWN, html: '<p>Стало</p>' };
                forumService.editMessage.mockReturnValue(posted(true, message));
                typeText('Стало');

                save();

                expect(forumService.editMessage).toHaveBeenCalledWith(100, 'Стало');
                expect(forumService.reply).not.toHaveBeenCalled();
                expect(edited).toEqual([{ topicId: 42, message, approved: true }]);
            });

            it('returns the empty reply form and forgets the change', () => {
                forumService.editMessage.mockReturnValue(posted(true));
                typeText('Стало');

                save();

                expect(content()).toBe('');
                expect(heading()).toBeUndefined();
                expect(drafts.discardSentChange).toHaveBeenCalledWith(CHANGE);
                expect(drafts.discardSent).not.toHaveBeenCalled();
            });

            it('says that an edit sent the message to a moderator', () => {
                forumService.editMessage.mockReturnValue(posted(false, OWN));
                typeText('Стало');

                save();

                expect(edited).toEqual([{ topicId: 42, message: OWN, approved: false }]);
                expect(spectator.inject(NotificationService).info).toHaveBeenCalledWith(
                    'Сообщение отправлено на модерацию и появится после проверки.',
                );
            });

            it('closes an untouched message without a request', () => {
                save();

                expect(forumService.editMessage).not.toHaveBeenCalled();
                expect(confirmation.open).not.toHaveBeenCalled();
                expect(heading()).toBeUndefined();
                expect(content()).toBe('');
            });

            it('shows why the forum refused the edit and keeps the text', () => {
                const errors = { title: undefined, text: undefined, other: 'Больше нельзя' };
                forumService.editMessage.mockReturnValue(of({ status: 'rejected', errors }));
                typeText('Стало');

                save();

                expect(spectator.query('[data-testid="composer-error"]')).toHaveText('Больше нельзя');
                expect(content()).toBe('Стало');
                expect(heading()).toBe('Редактирование');
            });

            it('goes on editing what the reader wrote while the edit was on its way', () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.editMessage.mockReturnValue(outcome);
                typeText('Стало');
                save();
                typeText('Стало. P.S.');

                outcome.next({ status: 'posted', result: { topicId: 42, message: OWN, approved: true } });
                spectator.detectChanges();

                expect(content()).toBe('Стало. P.S.');
                expect(heading()).toBe('Редактирование');
            });

            it('leaves the next topic alone when the edit is saved after the reader moved on', async () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.editMessage.mockReturnValue(outcome);
                typeText('Стало');
                save();
                await openTopic(43);
                typeText('Другой ответ');

                outcome.next({ status: 'posted', result: { topicId: 42, message: OWN, approved: true } });
                spectator.detectChanges();

                expect(drafts.discardSentChange).toHaveBeenCalledWith(CHANGE);
                expect(content()).toBe('Другой ответ');
            });

            it('tells about a refusal that comes after the reader moved on', async () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.editMessage.mockReturnValue(outcome);
                typeText('Стало');
                save();
                await openTopic(43);

                const errors = { title: undefined, text: 'Слишком коротко', other: undefined };
                outcome.next({ status: 'rejected', errors });
                spectator.detectChanges();

                expect(spectator.query('[data-testid="composer-error"]')).toBeNull();
                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                    'Правка не сохранена (Слишком коротко).',
                );
            });
        });

        describe('leaving', () => {
            beforeEach(() => openLast());

            it.each([
                ['Esc', (): unknown => press('Escape')],
                ['✕', (): unknown => spectator.click('[data-testid="composer-target-cancel"]')],
            ])('closes an untouched message on %s without a question', (_control, leave) => {
                leave();

                expect(confirmation.open).not.toHaveBeenCalled();
                expect(heading()).toBeUndefined();
                expect(content()).toBe('');
            });

            it('asks before it drops a change, and drops it for good', () => {
                confirmation.open.mockReturnValue(of('confirm'));
                typeText('Стало');

                press('Escape');

                expect(confirmation.open).toHaveBeenCalledTimes(1);
                expect(content()).toBe('');
                expect(heading()).toBeUndefined();
                expect(drafts.saveChange).toHaveBeenLastCalledWith({ ...CHANGE, text: '' });
            });

            it('goes on editing when the reader thinks better of it', () => {
                confirmation.open.mockReturnValue(of('cancel'));
                typeText('Стало');

                press('Escape');

                expect(content()).toBe('Стало');
                expect(heading()).toBe('Редактирование');
            });

            it('answers another message once the edit is left', () => {
                spectator.component.replyTo(createMessage());
                spectator.detectChanges();

                expect(heading()).toBe('Иванов И.И.');
                expect(content()).toBe('');
            });

            it('quotes another message once the edit is left, not into the edited text', () => {
                confirmation.open.mockReturnValue(of('confirm'));
                typeText('Стало');

                spectator.component.quote(createMessage({ html: '<p>цитата</p>' }));
                spectator.detectChanges();

                expect(content()).toBe('> цитата\n\n');
                expect(heading()).toBe('Иванов И.И.');
            });

            it('leaves Esc to the browser while nothing is edited', () => {
                press('Escape');

                expect(press('Escape')).toBe(false);
            });
        });

        describe('an unfinished change', () => {
            it('is stored as the reader types, apart from the reply', async () => {
                await openLast();

                typeText('Стало');

                expect(drafts.editChange).toHaveBeenLastCalledWith(CHANGE);
                expect(drafts.edit).not.toHaveBeenCalled();
            });

            it('is forgotten once the text is what the forum holds', async () => {
                await openLast();
                typeText('Стало');

                typeText('Было');

                expect(drafts.editChange).toHaveBeenLastCalledWith({ ...CHANGE, text: '' });
            });

            it('is stored when the reader leaves the topic, which starts the next one afresh', async () => {
                await openLast();
                typeText('Стало');

                await openTopic(43);

                expect(drafts.saveChange).toHaveBeenCalledWith(CHANGE);
                expect(drafts.save).not.toHaveBeenCalledWith(42, 'Стало');
                expect(heading()).toBeUndefined();
                expect(content()).toBe('');
            });

            it('opens with its topic, back in the edit', async () => {
                drafts.getChange.mockResolvedValue({ ...CHANGE, topicId: 43 });

                await openTopic(43);

                expect(drafts.getChange).toHaveBeenLastCalledWith(43);
                expect(content()).toBe('Стало');
                expect(heading()).toBe('Редактирование');
                expect(spectator.query('[data-testid="composer-target-text"]')).toHaveText('Было');
            });

            it('opens with its topic even while a reply to the topic left behind is on its way', async () => {
                forumService.reply.mockReturnValue(NEVER);
                typeText('Ответ');
                save();
                drafts.getChange.mockResolvedValue({ ...CHANGE, topicId: 43 });

                await openTopic(43);

                expect(content()).toBe('Стало');
                expect(heading()).toBe('Редактирование');
            });

            it('is saved and asked about like any other once it is back', async () => {
                drafts.getChange.mockResolvedValue({ ...CHANGE, topicId: 43 });
                await openTopic(43);
                confirmation.open.mockReturnValue(of('cancel'));
                forumService.editMessage.mockReturnValue(posted(true));

                press('Escape');
                save();

                expect(confirmation.open).toHaveBeenCalledTimes(1);
                expect(forumService.editMessage).toHaveBeenCalledWith(100, 'Стало');
            });

            it('opens ahead of an unsent reply, which comes back once the edit is over', async () => {
                confirmation.open.mockReturnValue(of('confirm'));
                drafts.get.mockResolvedValue('Начатый ответ');
                drafts.getChange.mockResolvedValue({ ...CHANGE, topicId: 43 });

                await openTopic(43);
                expect(content()).toBe('Стало');

                press('Escape');
                expect(content()).toBe('Начатый ответ');
                expect(heading()).toBeUndefined();
            });

            it('comes back on ↑ in place of the posted text', async () => {
                drafts.getChange.mockResolvedValue(CHANGE);

                await openLast();

                expect(content()).toBe('Стало');
            });

            it('of another message does not get into the one ↑ opens', async () => {
                drafts.getChange.mockResolvedValue({ ...CHANGE, messageId: 99 });

                await openLast();

                expect(content()).toBe('Было');
            });
        });

        describe('when a message is deleted', () => {
            const forget = (id: number): void => {
                spectator.component.forget(id);
                spectator.detectChanges();
            };

            it('drops the edit of that message without asking', async () => {
                await openLast();
                typeText('Стало');

                forget(OWN.id);

                expect(confirmation.open).not.toHaveBeenCalled();
                expect(heading()).toBeUndefined();
                expect(content()).toBe('');
            });

            it('keeps the text of a reply to that message, now a reply to the topic', () => {
                spectator.component.replyTo(OWN);
                typeText('Начатый ответ');

                forget(OWN.id);

                expect(heading()).toBeUndefined();
                expect(content()).toBe('Начатый ответ');
            });

            it('leaves alone what is written about another message', async () => {
                spectator.component.replyTo(createMessage({ id: 9, author: { id: 9, name: 'Петров П.П.' } }));
                forget(OWN.id);
                expect(heading()).toBe('Петров П.П.');

                spectator.component.editMessage(OWN);
                await settle();
                forget(9);
                expect(heading()).toBe('Редактирование');
            });
        });

        describe('chosen from the menu of a card', () => {
            const OTHER = createMessage({ id: 55, html: '<p>Чужое</p>' });

            const choose = async (message: ForumMessage): Promise<void> => {
                spectator.component.editMessage(message);
                await settle();
            };
            const startReply = (text: string): void => {
                spectator.component.replyTo(createMessage({ author: { id: 9, name: 'Петров П.П.' } }));
                typeText(text);
            };

            it('opens its markup with the cursor in the field, after the text', async () => {
                const focus = jest.spyOn(spectator.query(EditorComponent) as EditorComponent, 'focus');

                await choose(OTHER);

                expect(forumService.getMessageSource).toHaveBeenCalledWith(55);
                expect(heading()).toBe('Редактирование');
                expect(spectator.query('[data-testid="composer-target-text"]')).toHaveText('Чужое');
                expect(editorView().state.selection.main.head).toBe(4);
                expect(focus).toHaveBeenCalled();
            });

            it('sets a started reply aside and brings it back once the edit is saved', async () => {
                forumService.editMessage.mockReturnValue(posted(true, OTHER));
                startReply('Начатый ответ');

                await choose(OTHER);
                expect(content()).toBe('Было');
                typeText('Стало');
                save();

                expect(content()).toBe('Начатый ответ');
                expect(heading()).toBe('Петров П.П.');
                expect(sendButton()).toHaveText('Отправить');
            });

            it('brings the reply back once the edit is left', async () => {
                startReply('Начатый ответ');
                await choose(OTHER);

                spectator.click('[data-testid="composer-target-cancel"]');

                expect(content()).toBe('Начатый ответ');
                expect(heading()).toBe('Петров П.П.');
            });

            it('stores both the reply and the change when the reader leaves the topic', async () => {
                startReply('Начатый ответ');
                await choose(OTHER);
                typeText('Стало');

                await openTopic(43);

                expect(drafts.save).toHaveBeenCalledWith(42, 'Начатый ответ');
                expect(drafts.saveChange).toHaveBeenCalledWith(
                    expect.objectContaining({ messageId: 55, text: 'Стало' }),
                );
                expect(content()).toBe('');
            });

            it('quotes into the reply set aside once the edit is left', async () => {
                startReply('Начатый ответ');
                await choose(OTHER);

                spectator.component.quote(createMessage({ html: '<p>цитата</p>' }));
                spectator.detectChanges();

                expect(content()).toBe('> цитата\n\nНачатый ответ');
            });

            it('asks before it drops a change to another message', async () => {
                confirmation.open.mockReturnValue(of('cancel'));
                await choose(OWN);
                typeText('Стало');
                forumService.getMessageSource.mockClear();

                await choose(OTHER);

                expect(confirmation.open).toHaveBeenCalledTimes(1);
                expect(forumService.getMessageSource).not.toHaveBeenCalled();
                expect(content()).toBe('Стало');
            });

            it('opens the message chosen last when the first is slow to load', async () => {
                const slow = new Subject<string>();
                forumService.getMessageSource.mockReturnValueOnce(slow);
                await choose(OWN);

                await choose(OTHER);
                slow.next('Медленное');
                slow.complete();
                await settle();

                expect(spectator.query('[data-testid="composer-target-text"]')).toHaveText('Чужое');
                expect(content()).toBe('Было');
            });

            it('keeps the field expanded when a reply is posted during the edit', async () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.reply.mockReturnValue(outcome);
                startReply('Ответ');
                save();
                await choose(OTHER);
                spectator.click('[data-testid="composer-expand"]');

                outcome.next({ status: 'posted', result: { topicId: 42, message: OWN, approved: true } });

                expect(spectator.component.expanded()).toBe(true);
            });

            it('goes on with the message already being edited', async () => {
                await choose(OTHER);
                typeText('Стало');
                forumService.getMessageSource.mockClear();

                await choose(OTHER);

                expect(confirmation.open).not.toHaveBeenCalled();
                expect(forumService.getMessageSource).not.toHaveBeenCalled();
                expect(content()).toBe('Стало');
            });

            it('hands on a reply that is posted meanwhile and leaves nothing of it for later', async () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.reply.mockReturnValue(outcome);
                const sent: ForumMessage[] = [];
                spectator.output<ForumMessage>('posted').subscribe(value => sent.push(value));
                startReply('Ответ');
                save();
                await choose(OTHER);

                outcome.next({ status: 'posted', result: { topicId: 42, message: OWN, approved: true } });
                outcome.complete();
                spectator.detectChanges();

                expect(sent).toEqual([OWN]);
                expect(content()).toBe('Было');
                press('Escape');
                expect(content()).toBe('');
                expect(heading()).toBeUndefined();
            });

            it('tells of a reply refused meanwhile without blaming the edit', async () => {
                const outcome = new Subject<ForumPostOutcome>();
                forumService.reply.mockReturnValue(outcome);
                startReply('Ответ');
                save();
                await choose(OTHER);

                const errors = { title: undefined, text: 'Слишком коротко', other: undefined };
                outcome.next({ status: 'rejected', errors });
                outcome.complete();
                spectator.detectChanges();

                expect(spectator.query('[data-testid="composer-error"]')).toBeNull();
                expect(spectator.inject(NotificationService).error).toHaveBeenCalledWith(
                    'Сообщение не отправлено (Слишком коротко).',
                );
                press('Escape');
                expect(content()).toBe('Ответ');
            });

            it.each([
                ['saved', (): void => save()],
                ['left', (): unknown => press('Escape')],
            ])('shrinks the expanded field back once the edit is %s', async (_end, finish) => {
                confirmation.open.mockReturnValue(of('confirm'));
                forumService.editMessage.mockReturnValue(posted(true, OTHER));
                await choose(OTHER);
                typeText('Стало');
                spectator.click('[data-testid="composer-expand"]');

                finish();

                expect(spectator.component.expanded()).toBe(false);
            });

            it('hides the refusal of a reply it sets aside', async () => {
                const errors = { title: undefined, text: 'Слишком коротко', other: undefined };
                forumService.reply.mockReturnValue(of({ status: 'rejected', errors }));
                startReply('Ответ');
                save();

                await choose(OTHER);

                expect(spectator.query('[data-testid="composer-error"]')).toBeNull();
            });
        });
    });
});
