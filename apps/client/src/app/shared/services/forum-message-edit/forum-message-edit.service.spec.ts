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

    describe('confirmLeaving', () => {
        const leave = (text: string): boolean => {
            let left = false;
            spectator.service.confirmLeaving(text).subscribe(() => (left = true));
            return left;
        };

        it.each([
            ['the posted text', 'Было'],
            ['a blank text', ' \n'],
        ])('asks nothing about %s', (_case, text) => {
            spectator.service.start(EDITED);

            expect(leave(text)).toBe(true);
            expect(confirmation.open).not.toHaveBeenCalled();
        });

        it.each([
            ['confirm', true],
            ['cancel', false],
            [undefined, false],
        ])('answered %s to a change, lets it go: %s', (answer, left) => {
            confirmation.open.mockReturnValue(of(answer));
            spectator.service.start(EDITED);

            expect(leave('Стало')).toBe(left);
        });

        it('asks about a change brought back from a draft', () => {
            confirmation.open.mockReturnValue(of('cancel'));
            spectator.service.resume(CHANGE);

            leave('Стало');

            expect(spectator.service.message()).toEqual({ ...EDITED, source: undefined });
            expect(confirmation.open).toHaveBeenCalledTimes(1);
        });
    });

    describe('the draft', () => {
        it('holds the change', () => {
            spectator.service.keepDraft(TOPIC_ID, EDITED, 'Стало');
            spectator.service.storeDraft(TOPIC_ID, EDITED, 'Стало');

            expect(drafts.editChange).toHaveBeenCalledWith(CHANGE);
            expect(drafts.saveChange).toHaveBeenCalledWith(CHANGE);
        });

        it('is dropped once the text is the posted one again', () => {
            spectator.service.keepDraft(TOPIC_ID, EDITED, 'Было');

            expect(drafts.editChange).toHaveBeenCalledWith({ ...CHANGE, text: '' });
        });

        it('goes with the change that was saved', () => {
            spectator.service.discardSentDraft(TOPIC_ID, EDITED, 'Стало');

            expect(drafts.discardSentChange).toHaveBeenCalledWith(CHANGE);
        });
    });
});
