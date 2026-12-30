import { EditedMessage, ForumMessageEditService, LoadedEdit } from './forum-message-edit.service';
import { ForumDraftService, ForumMessageChange } from '../../../services/forum/forum-draft.service';
import { mockForumDraftProvider } from '../../../services/forum/forum-draft.testing';
import { ForumService } from '../../../services/forum/forum.service';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ForumMessage } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, of } from 'rxjs';

const TOPIC_ID = 42;
const POSTED: ForumMessage = {
    id: 100,
    parentId: undefined,
    author: { id: 7, name: 'Иванов И.И.' },
    createdAt: new Date('2025-03-15T10:00:00Z'),
    html: '<p>Было</p>',
    editable: true,
};
const EDITED: EditedMessage = { id: 100, excerpt: 'Было', source: 'Было' };
const CHANGE: ForumMessageChange = { topicId: TOPIC_ID, messageId: 100, excerpt: 'Было', text: 'Стало' };

describe('ForumMessageEditService', () => {
    let spectator: SpectatorService<ForumMessageEditService>;
    let drafts: jest.Mocked<ForumDraftService>;
    let confirmation: jest.Mocked<ConfirmationService>;

    const createService = createServiceFactory({
        service: ForumMessageEditService,
        providers: [
            mockLoggerProvider(),
            mockForumDraftProvider(),
            mockProvider(ForumService, { getMessageSource: jest.fn().mockReturnValue(of('Было')) }),
            mockProvider(ConfirmationService),
        ],
    });

    beforeEach(() => {
        spectator = createService();
        drafts = spectator.inject(ForumDraftService);
        confirmation = spectator.inject(ConfirmationService);
    });

    describe('load', () => {
        const load = (): Promise<LoadedEdit> => firstValueFrom(spectator.service.load(TOPIC_ID, POSTED));

        it('goes on from the posted markup', async () => {
            await expect(load()).resolves.toEqual({ message: EDITED, text: 'Было' });
        });

        it('goes on from the change left unfinished, still telling it from the posted markup', async () => {
            drafts.getChange.mockResolvedValue(CHANGE);

            await expect(load()).resolves.toEqual({ message: EDITED, text: 'Стало' });
        });

        it('leaves alone a change to another message', async () => {
            drafts.getChange.mockResolvedValue({ ...CHANGE, messageId: 99 });

            await expect(load()).resolves.toEqual({ message: EDITED, text: 'Было' });
        });
    });

    describe('leave', () => {
        const leave = (): boolean => {
            let left = false;
            spectator.service.leave(TOPIC_ID).subscribe(() => (left = true));
            return left;
        };

        it.each([
            ['the posted text', 'Было'],
            ['a blank text', ' \n'],
        ])('asks nothing about %s', (_case, text) => {
            spectator.service.start({ message: EDITED, text });

            expect(leave()).toBe(true);
            expect(confirmation.open).not.toHaveBeenCalled();
            expect(spectator.service.message()).toBeUndefined();
        });

        it('drops a change and its draft on the reader’s word', () => {
            confirmation.open.mockReturnValue(of('confirm'));
            spectator.service.start({ message: EDITED, text: 'Стало' });

            expect(leave()).toBe(true);
            expect(drafts.saveChange).toHaveBeenCalledWith({ ...CHANGE, text: '' });
            expect(spectator.service.message()).toBeUndefined();
            expect(spectator.service.text()).toBe('');
        });

        it.each(['cancel', undefined])('keeps a change when the reader answers %s', answer => {
            confirmation.open.mockReturnValue(of(answer));
            spectator.service.start({ message: EDITED, text: 'Стало' });

            expect(leave()).toBe(false);
            expect(drafts.saveChange).not.toHaveBeenCalled();
            expect(spectator.service.text()).toBe('Стало');
        });

        it('asks about a change brought back from a draft', () => {
            confirmation.open.mockReturnValue(of('cancel'));
            spectator.service.resume(CHANGE);

            leave();

            expect(spectator.service.message()).toEqual({ ...EDITED, source: undefined });
            expect(confirmation.open).toHaveBeenCalledTimes(1);
        });
    });

    it('discards a change and its draft without asking', () => {
        spectator.service.start({ message: EDITED, text: 'Стало' });

        spectator.service.discard(TOPIC_ID);

        expect(confirmation.open).not.toHaveBeenCalled();
        expect(drafts.saveChange).toHaveBeenCalledWith({ ...CHANGE, text: '' });
        expect(spectator.service.message()).toBeUndefined();
    });

    describe('the draft', () => {
        it('holds the change', () => {
            spectator.service.start({ message: EDITED, text: 'Было' });

            spectator.service.type(TOPIC_ID, 'Стало');
            spectator.service.store(TOPIC_ID);

            expect(drafts.editChange).toHaveBeenCalledWith(CHANGE);
            expect(drafts.saveChange).toHaveBeenCalledWith(CHANGE);
        });

        it('is dropped once the text is the posted one again', () => {
            spectator.service.start({ message: EDITED, text: 'Стало' });

            spectator.service.type(TOPIC_ID, 'Было');

            expect(drafts.editChange).toHaveBeenCalledWith({ ...CHANGE, text: '' });
        });

        it('is left alone while nothing is edited', () => {
            spectator.service.store(TOPIC_ID);

            expect(drafts.saveChange).not.toHaveBeenCalled();
        });
    });

    describe('settle', () => {
        const SAVED: ForumMessage = { ...POSTED, html: '<p>Стало</p>' };

        it('ends the edit whose text was saved, with its draft', () => {
            spectator.service.start({ message: EDITED, text: 'Стало' });

            spectator.service.settle(TOPIC_ID, EDITED, 'Стало', SAVED);

            expect(drafts.discardSentChange).toHaveBeenCalledWith(CHANGE);
            expect(spectator.service.message()).toBeUndefined();
        });

        it('goes on from what was saved when the reader has written on since', () => {
            spectator.service.start({ message: EDITED, text: 'Стало иначе' });

            spectator.service.settle(TOPIC_ID, EDITED, 'Стало', SAVED);

            expect(spectator.service.message()).toEqual({ id: 100, excerpt: 'Стало', source: 'Стало' });
            expect(spectator.service.text()).toBe('Стало иначе');
        });

        it('leaves alone the edit of another message', () => {
            const other: EditedMessage = { ...EDITED, id: 101 };
            spectator.service.start({ message: other, text: 'Стало' });

            spectator.service.settle(TOPIC_ID, EDITED, 'Стало', SAVED);

            expect(spectator.service.message()).toEqual(other);
        });
    });
});
