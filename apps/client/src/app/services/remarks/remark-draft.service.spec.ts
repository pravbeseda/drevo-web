import { RemarkDraft, RemarkDraftService } from './remark-draft.service';
import { RemarkService } from './remark.service';
import { Draft, DraftInput, DraftStorageService, LoggerService } from '@drevo-web/core';
import { mockDraftStorageProvider, mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { RemarkedEdit } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, NEVER, of, throwError, toArray } from 'rxjs';

const edit: RemarkedEdit = { pageId: 5, authorId: 41, isOpen: true, lastVersionId: 700 };

describe('RemarkDraftService', () => {
    let spectator: SpectatorService<RemarkDraftService>;
    let storage: jest.Mocked<DraftStorageService>;
    let remarks: jest.Mocked<RemarkService>;
    let stored: Map<string, Draft>;

    const createService = createServiceFactory({
        service: RemarkDraftService,
        providers: [mockLoggerProvider(), mockDraftStorageProvider()],
        mocks: [RemarkService],
    });

    const draft = (id: number, overrides: Partial<RemarkDraft> = {}): RemarkDraft => ({
        id,
        versionId: 700,
        text: `Замечание ${id}`,
        ...overrides,
    });

    /** All the drafts that are found, in the order they were begun. */
    const load = async (): Promise<readonly RemarkDraft[]> => {
        const found = await firstValueFrom(spectator.service.load('articles', 700, edit).pipe(toArray()));
        return found.flat().sort((a, b) => a.id - b.id);
    };

    beforeEach(() => {
        spectator = createService();
        storage = spectator.inject(DraftStorageService);
        remarks = spectator.inject(RemarkService);
        stored = new Map();
        storage.save.mockImplementation((input: DraftInput) => {
            stored.set(input.route, { ...input, userId: 'reviewer', time: 0 });
            return Promise.resolve();
        });
        storage.deleteByRoute.mockImplementation(route => {
            stored.delete(route);
            return Promise.resolve();
        });
        storage.getAll.mockImplementation(() => Promise.resolve([...stored.values()]));
    });

    it('should bring back the drafts of a version, in the order they were begun', async () => {
        const quoted = draft(2, { quote: { text: 'сгорел весной', place: { versionId: 700, from: 18, to: 31 } } });
        spectator.service.save('articles', edit, quoted);
        spectator.service.save('articles', edit, draft(1));

        expect(await load()).toEqual([draft(1), quoted]);
        expect(remarks.getList).not.toHaveBeenCalled();
    });

    it('should keep the drafts of other pages, authors and kinds out of it', async () => {
        spectator.service.save('articles', edit, draft(1));
        spectator.service.save('news', edit, draft(2));
        spectator.service.save('articles', { ...edit, pageId: 6 }, draft(3));
        spectator.service.save('articles', { ...edit, authorId: 42 }, draft(4));
        stored.set('/forum/topic/7', {
            userId: 'reviewer',
            route: '/forum/topic/7',
            title: '',
            text: 'Ответ',
            time: 0,
        });

        expect(await load()).toEqual([draft(1)]);
    });

    it('should offer a draft left on another version of the same edit', async () => {
        const older = draft(1, { versionId: 690 });
        spectator.service.save('articles', edit, older);
        spectator.service.save('articles', edit, draft(2));
        remarks.getList.mockReturnValue(of({ edit: { ...edit }, canAdd: true, remarks: [] }));

        expect(await load()).toEqual([older, draft(2)]);
        expect(remarks.getList).toHaveBeenCalledTimes(1);
        expect(remarks.getList).toHaveBeenCalledWith('articles', 690);
    });

    it('should not keep the drafts of the version waiting for what is known of another one', async () => {
        spectator.service.save('articles', edit, draft(1, { versionId: 690 }));
        spectator.service.save('articles', edit, draft(2));
        remarks.getList.mockReturnValue(NEVER);

        expect(await firstValueFrom(spectator.service.load('articles', 700, edit))).toEqual([draft(2)]);
    });

    it('should not offer a draft left on an edit decided since', async () => {
        spectator.service.save('articles', edit, draft(1, { versionId: 600 }));
        const decided = { ...edit, isOpen: false, lastVersionId: 610 };
        remarks.getList.mockReturnValue(of({ edit: decided, canAdd: false, remarks: [] }));

        expect(await load()).toEqual([]);
    });

    it('should leave out a draft whose version does not answer, and keep it stored', async () => {
        spectator.service.save('articles', edit, draft(1, { versionId: 600 }));
        spectator.service.save('articles', edit, draft(2));
        remarks.getList.mockReturnValue(throwError(() => new Error('404')));

        expect(await load()).toEqual([draft(2)]);
        expect(stored.size).toBe(2);
    });

    it('should skip a stored draft it cannot read', async () => {
        spectator.service.save('articles', edit, draft(1));
        await load();
        const route = [...stored.keys()][0];
        stored.set(`${route}1`, { userId: 'reviewer', route: `${route}1`, title: '', text: 'not json', time: 0 });
        stored.set(`${route}2`, { userId: 'reviewer', route: `${route}2`, title: '', text: '{"text":5}', time: 0 });

        expect(await load()).toEqual([draft(1)]);
    });

    it('should store the last of several changes, one write after another', async () => {
        let finishFirst: () => void = () => undefined;
        storage.save.mockImplementationOnce(
            () =>
                new Promise(resolve => {
                    finishFirst = resolve;
                }),
        );
        spectator.service.save('articles', edit, draft(1, { text: 'Н' }));
        await Promise.resolve();
        spectator.service.save('articles', edit, draft(1, { text: 'Ну' }));
        spectator.service.save('articles', edit, draft(1, { text: 'Нужен' }));
        expect(storage.save).toHaveBeenCalledTimes(1);

        finishFirst();

        expect(await load()).toEqual([draft(1, { text: 'Нужен' })]);
        expect(storage.save).toHaveBeenCalledTimes(2);
    });

    it('should delete a draft, and not bring it back with a change still waiting', async () => {
        spectator.service.save('articles', edit, draft(1));
        spectator.service.save('articles', edit, draft(1, { text: 'Ещё' }));
        spectator.service.remove('articles', draft(1));

        expect(await load()).toEqual([]);
        expect(stored.size).toBe(0);
    });

    it('should not keep an empty form, unless words are chosen for it', async () => {
        const quoted = draft(2, { text: '', quote: { text: 'сгорел весной', place: undefined } });
        spectator.service.save('articles', edit, draft(1));
        spectator.service.save('articles', edit, draft(1, { text: '  ' }));
        spectator.service.save('articles', edit, quoted);

        expect(await load()).toEqual([quoted]);
    });

    it('should go on after a write that failed', async () => {
        const error = new Error('quota');
        storage.save.mockRejectedValueOnce(error);
        spectator.service.save('articles', edit, draft(1));
        spectator.service.save('articles', edit, draft(2));

        expect(await load()).toEqual([draft(2)]);
        const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;
        expect(logger.mockLogger.error).toHaveBeenCalledWith('Failed to store a remark draft', error);
    });

    it('should open without drafts where the storage does not', async () => {
        storage.getAll.mockRejectedValue(new Error('closed'));

        expect(await load()).toEqual([]);
    });
});
