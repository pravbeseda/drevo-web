import { ForumMessageRemovalService, RemovedMessage } from './forum-message-removal.service';
import { CountsInvalidationService } from '../counts/counts-invalidation.service';
import { ForumDraftService } from './forum-draft.service';
import { mockForumDraftProvider } from './forum-draft.testing';
import { ForumService } from './forum.service';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { MockLogger, MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { expectObjectLike } from '@drevo-web/shared/testing';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { createServiceFactory, mockProvider, SpectatorService, SpyObject } from '@ngneat/spectator/jest';
import { of, throwError } from 'rxjs';

const TOPIC_ID = 42;
const MESSAGE_ID = 100;

describe('ForumMessageRemovalService', () => {
    let spectator: SpectatorService<ForumMessageRemovalService>;
    let forumService: jest.Mocked<ForumService>;
    let confirmation: jest.Mocked<ConfirmationService>;
    let notification: SpyObject<NotificationService>;
    let logger: MockLogger;

    const createService = createServiceFactory({
        service: ForumMessageRemovalService,
        providers: [
            mockLoggerProvider(),
            mockForumDraftProvider(),
            mockProvider(ForumService),
            mockProvider(ConfirmationService),
            mockProvider(NotificationService),
            mockProvider(CountsInvalidationService),
        ],
    });

    beforeEach(() => {
        spectator = createService();
        forumService = spectator.inject(ForumService);
        forumService.deleteMessage.mockReturnValue(of(undefined));
        confirmation = spectator.inject(ConfirmationService);
        confirmation.open.mockReturnValue(of('confirm'));
        notification = spectator.inject(NotificationService);
        logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;
    });

    /** What the service announced as deleted. */
    const remove = (opensTopic = false): readonly RemovedMessage[] => {
        const removed: RemovedMessage[] = [];
        spectator.service.removed$.subscribe(message => removed.push(message));
        spectator.service.delete({ topicId: TOPIC_ID, messageId: MESSAGE_ID, opensTopic });
        return removed;
    };

    it('deletes the message once the moderator has confirmed it', () => {
        expect(remove()).toEqual([{ topicId: TOPIC_ID, messageId: MESSAGE_ID, opensTopic: false }]);

        expect(confirmation.open).toHaveBeenCalledWith(expectObjectLike({ title: 'Удалить сообщение?' }));
        expect(forumService.deleteMessage).toHaveBeenCalledWith(MESSAGE_ID);
        expect(notification.success).toHaveBeenCalledWith('Сообщение удалено');
    });

    it('warns that the first message takes the whole topic with it', () => {
        expect(remove(true)).toEqual([{ topicId: TOPIC_ID, messageId: MESSAGE_ID, opensTopic: true }]);

        expect(confirmation.open).toHaveBeenCalledWith(expectObjectLike({ title: 'Удалить всю тему?' }));
        expect(notification.success).toHaveBeenCalledWith('Тема удалена');
    });

    it.each(['cancel', undefined])('deletes nothing when the moderator answers %s', answer => {
        confirmation.open.mockReturnValue(of(answer));

        expect(remove()).toEqual([]);

        expect(forumService.deleteMessage).not.toHaveBeenCalled();
    });

    it('drops the stored edit of the message, which the topic would bring back', () => {
        remove();

        expect(spectator.inject(ForumDraftService).discardChange).toHaveBeenCalledWith(TOPIC_ID, MESSAGE_ID);
    });

    it('has the unread badge counted again', () => {
        remove();

        expect(spectator.inject(CountsInvalidationService).invalidate).toHaveBeenCalledTimes(1);
    });

    it('leaves a failure to the error toast and logs it', () => {
        const failure = new Error('offline');
        forumService.deleteMessage.mockReturnValue(throwError(() => failure));

        expect(remove()).toEqual([]);

        expect(notification.success).not.toHaveBeenCalled();
        expect(spectator.inject(ForumDraftService).discardChange).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith('Failed to delete a message', failure);
    });
});
