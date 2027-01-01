import { RemarkDraft, RemarkDraftService } from '../../../services/remarks/remark-draft.service';
import { RemarkService } from '../../../services/remarks/remark.service';
import { AuthService } from '../../../services/auth/auth.service';
import { RemarksStore } from './remarks.store';
import { createRemark, createRemarkList } from './remarks.testing';
import { LoggerService } from '@drevo-web/core';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { RemarkList, RemarkOutcome, User } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of, Subject, throwError } from 'rxjs';

describe('RemarksStore', () => {
    let spectator: SpectatorService<RemarksStore>;
    let store: RemarksStore;
    let remarkService: jest.Mocked<RemarkService>;
    let draftService: jest.Mocked<RemarkDraftService>;

    const auth: { currentUser: User | undefined } = { currentUser: undefined };

    const createService = createServiceFactory({
        service: RemarksStore,
        providers: [mockLoggerProvider(), { provide: AuthService, useValue: auth }],
        mocks: [RemarkService, RemarkDraftService],
    });

    const list = createRemarkList({ remarks: [createRemark({ id: 17 })] });
    const later = createRemarkList({ remarks: [createRemark({ id: 17 }), createRemark({ id: 18, number: 4 })] });
    const first: RemarkDraft = { id: 1, versionId: 690, text: 'Первое', quote: undefined };
    const second: RemarkDraft = { id: 2, versionId: 700, text: 'Второе', quote: undefined };
    const third: RemarkDraft = { id: 3, versionId: 700, text: 'Третье', quote: undefined };

    const saved = (answer: RemarkList): RemarkOutcome => ({ status: 'saved', list: answer });
    const open = (drafts: readonly RemarkDraft[] = []): void => {
        draftService.load.mockReturnValue(of(drafts));
        store.open('articles', 700);
    };
    const shown = (): readonly number[] => store.drafts().map(draft => draft.id);

    beforeEach(() => {
        auth.currentUser = createMockUser({ login: 'olga' });
        spectator = createService();
        store = spectator.service;
        remarkService = spectator.inject(RemarkService);
        draftService = spectator.inject(RemarkDraftService);
        remarkService.getList.mockReturnValue(of(list));
    });

    describe('opening', () => {
        it('should hold the list and the drafts of the version', () => {
            open([first]);

            expect(remarkService.getList).toHaveBeenCalledWith('articles', 700);
            expect(store.list()).toBe(list);
            expect(store.canAdd()).toBe(true);
            expect(draftService.load).toHaveBeenCalledWith('articles', 700, list.edit);
            expect(store.drafts()).toEqual([{ ...first, isSending: false, refusal: undefined }]);
        });

        it('should say that the list did not load, and load it on another try', () => {
            const error = new Error('offline');
            remarkService.getList.mockReturnValueOnce(throwError(() => error));
            open();
            expect(store.loadFailed()).toBe(true);
            expect(store.list()).toBeUndefined();
            const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;
            expect(logger.mockLogger.error).toHaveBeenCalledWith('Failed to load the remarks', {
                versionId: 700,
                error,
            });

            store.reload();

            expect(store.loadFailed()).toBe(false);
            expect(store.list()).toBe(list);
        });

        it('should let nothing be written on an edit already decided', () => {
            remarkService.getList.mockReturnValue(of(createRemarkList({ canAdd: false })));

            open();

            expect(store.canAdd()).toBe(false);
        });

        it('should keep a draft begun before the stored ones were read', () => {
            const stored = new Subject<readonly RemarkDraft[]>();
            draftService.load.mockReturnValue(stored);
            store.open('articles', 700);
            const id = store.addDraft();

            stored.next([second]);
            stored.next([first]);

            expect(shown()).toEqual([1, 2, id]);
        });
    });

    describe('drafts', () => {
        it('should open any number of forms at once, each with an id of its own', () => {
            open();

            const ids = [store.addDraft(), store.addDraft(), store.addDraft()];

            expect(new Set(ids).size).toBe(3);
            expect(shown()).toEqual(ids);
            expect(store.drafts()[0]).toEqual(expect.objectContaining({ versionId: 700, text: '' }));
        });

        it('should store what is typed', () => {
            open([first, second]);

            store.editDraft(1, 'Первое, исправленное');

            const changed = { ...first, text: 'Первое, исправленное' };
            expect(store.drafts()[0]).toEqual(expect.objectContaining(changed));
            expect(draftService.save).toHaveBeenCalledWith('articles', list.edit, changed);
        });

        it('should take a draft away, and all of them', () => {
            open([first, second, third]);

            store.removeDraft(2);
            expect(shown()).toEqual([1, 3]);
            expect(draftService.remove).toHaveBeenCalledWith('articles', expect.objectContaining({ id: 2 }));

            store.removeAllDrafts();
            expect(shown()).toEqual([]);
            expect(draftService.remove).toHaveBeenCalledTimes(3);
        });
    });

    describe('publishing', () => {
        it('should send a draft to the version it was written to and show the list that comes back', () => {
            const quote = { text: 'сгорел весной', place: { versionId: 690, from: 1, to: 14 } };
            open([{ ...first, text: '  Первое ', quote }, second]);
            remarkService.add.mockReturnValue(of(saved(later)));

            store.publish(1);

            expect(remarkService.add).toHaveBeenCalledWith('articles', 690, { text: 'Первое', quote });
            expect(store.list()).toBe(later);
            expect(shown()).toEqual([2]);
            expect(draftService.remove).toHaveBeenCalledWith('articles', expect.objectContaining({ id: 1 }));
        });

        it('should send a draft once, however often its button is pressed', () => {
            open([first]);
            const answer = new Subject<RemarkOutcome>();
            remarkService.add.mockReturnValue(answer);

            store.publish(1);
            store.publish(1);
            store.publishAll();
            expect(store.drafts()[0].isSending).toBe(true);
            answer.next(saved(later));
            answer.complete();

            expect(remarkService.add).toHaveBeenCalledTimes(1);
            expect(shown()).toEqual([]);
        });

        it('should send all of them one after another, and leave out an empty one', () => {
            open([first, { ...second, text: ' ' }, third]);
            const answers = [new Subject<RemarkOutcome>(), new Subject<RemarkOutcome>()];
            remarkService.add.mockReturnValueOnce(answers[0]).mockReturnValueOnce(answers[1]);
            expect(store.readyCount()).toBe(2);

            store.publishAll();
            expect(remarkService.add).toHaveBeenCalledTimes(1);
            answers[0].next(saved(list));
            answers[0].complete();
            expect(remarkService.add).toHaveBeenCalledTimes(2);
            answers[1].next(saved(later));
            answers[1].complete();

            expect(shown()).toEqual([2]);
            expect(store.list()).toBe(later);
        });

        it('should send nothing more once another reader has signed in', () => {
            open([first, second]);
            const answer = new Subject<RemarkOutcome>();
            remarkService.add.mockReturnValue(answer);

            store.publishAll();
            auth.currentUser = createMockUser({ login: 'petr' });
            answer.next(saved(later));
            answer.complete();

            expect(remarkService.add).toHaveBeenCalledTimes(1);
            expect(store.drafts()).toEqual([{ ...second, isSending: false, refusal: undefined }]);
        });

        it('should keep a refused one with its reason and go on with the rest', () => {
            open([first, second, third]);
            remarkService.add
                .mockReturnValueOnce(of({ status: 'refused', reason: 'Слишком длинное', isOutdated: false }))
                .mockReturnValueOnce(throwError(() => new Error('offline')))
                .mockReturnValueOnce(of(saved(later)));

            store.publishAll();

            expect(store.drafts().map(({ id, isSending, refusal }) => ({ id, isSending, refusal }))).toEqual([
                { id: 1, isSending: false, refusal: 'Слишком длинное' },
                {
                    id: 2,
                    isSending: false,
                    refusal: 'Не удалось отправить. Текст остался здесь, попробуйте ещё раз.',
                },
            ]);
            expect(draftService.remove).toHaveBeenCalledTimes(1);
        });

        it('should forget the reason once the draft is changed or sent again', () => {
            open([first]);
            remarkService.add.mockReturnValue(of({ status: 'refused', reason: 'Слишком длинное', isOutdated: false }));
            store.publish(1);

            store.editDraft(1, 'Короче');
            expect(store.drafts()[0].refusal).toBeUndefined();
        });

        it('should read the list again when a moderator has decided meanwhile', () => {
            open([first]);
            const decided = createRemarkList({ canAdd: false });
            remarkService.getList.mockReturnValue(of(decided));
            remarkService.add.mockReturnValue(of({ status: 'refused', reason: 'Уже решено', isOutdated: true }));

            store.publish(1);

            expect(store.list()).toBe(decided);
            expect(store.drafts()[0].refusal).toBe('Уже решено');
        });

        it('should keep the list on the screen when it cannot be read again', () => {
            open([first]);
            remarkService.getList.mockReturnValue(throwError(() => new Error('offline')));
            remarkService.add.mockReturnValue(of({ status: 'refused', reason: 'Уже решено', isOutdated: true }));

            store.publish(1);

            expect(store.list()).toBe(list);
            expect(store.loadFailed()).toBe(false);
        });
    });

    it('should read the list again on request, after the writes on their way', () => {
        open([first]);
        const published = new Subject<RemarkOutcome>();
        remarkService.add.mockReturnValue(published);
        store.publish(1);
        const decided = createRemarkList({ canAdd: false });
        remarkService.getList.mockReturnValue(of(decided));

        store.refresh();
        expect(store.list()).toBe(list);
        published.next(saved(later));
        published.complete();

        expect(store.list()).toBe(decided);
    });

    it('should not let a late first answer bring back what a decision has taken away', () => {
        const first$ = new Subject<RemarkList>();
        const decided = createRemarkList({ canAdd: false });
        remarkService.getList.mockReturnValueOnce(first$).mockReturnValueOnce(of(decided));
        open();

        store.refresh();
        first$.next(list);
        first$.complete();

        expect(store.list()).toBe(decided);
    });

    it('should refresh nothing while there is no list, and let the next try go at once', () => {
        remarkService.getList.mockReturnValueOnce(throwError(() => new Error('offline')));
        open();

        store.refresh();
        expect(remarkService.getList).toHaveBeenCalledTimes(1);
        expect(store.loadFailed()).toBe(true);
        store.reload();

        expect(store.list()).toBe(list);
        expect(store.loadFailed()).toBe(false);
    });

    describe('deleting a remark', () => {
        it('should show the remarks left', () => {
            open();
            const left = createRemarkList();
            const answer = new Subject<RemarkOutcome>();
            remarkService.delete.mockReturnValue(answer);

            store.deleteRemark(17);
            store.deleteRemark(17);
            expect(store.deletions().get(17)).toEqual({ isSending: true, refusal: undefined });
            answer.next(saved(left));
            answer.complete();

            expect(remarkService.delete).toHaveBeenCalledTimes(1);
            expect(store.list()).toBe(left);
            expect(store.deletions().has(17)).toBe(false);
        });

        it.each([
            [of<RemarkOutcome>({ status: 'refused', reason: 'Удалить нельзя', isOutdated: false }), 'Удалить нельзя'],
            [throwError(() => new Error('offline')), 'Не удалось удалить замечание. Попробуйте ещё раз.'],
        ])('should say why it stays', (answer$, reason) => {
            open();
            remarkService.delete.mockReturnValue(answer$);

            store.deleteRemark(17);

            expect(store.deletions().get(17)).toEqual({ isSending: false, refusal: reason });
            expect(store.list()).toBe(list);
        });

        it('should wait for a write on its way, so that the last list is the latest', () => {
            open([first]);
            const published = new Subject<RemarkOutcome>();
            remarkService.add.mockReturnValue(published);
            remarkService.delete.mockReturnValue(of(saved(createRemarkList())));

            store.publish(1);
            store.deleteRemark(17);
            expect(remarkService.delete).not.toHaveBeenCalled();
            published.next(saved(later));
            published.complete();

            expect(remarkService.delete).toHaveBeenCalledWith(17);
            expect(store.list()?.remarks).toEqual([]);
        });
    });
});
