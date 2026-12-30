import { ForumDraftService, ForumMessageChange } from './forum-draft.service';
import { mockForumDraftProvider } from './forum-draft.testing';
import { ForumPostingService, PostedText } from './forum-posting.service';
import { ForumService } from './forum.service';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { MockLogger, MockLoggerService, mockLoggerProvider } from '@drevo-web/core/testing';
import { ForumMessage, ForumPostErrors, ForumPostOutcome } from '@drevo-web/shared';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { of, Subject } from 'rxjs';

const TOPIC_ID = 42;
const MESSAGE: ForumMessage = {
    id: 100,
    parentId: undefined,
    author: { id: 7, name: 'Иванов И.И.' },
    createdAt: new Date('2025-03-15T10:00:00Z'),
    html: '<p>Ответ</p>',
    editable: true,
};
const CHANGE: ForumMessageChange = { topicId: TOPIC_ID, messageId: 100, excerpt: 'Было', text: 'Стало' };
const REFUSED: ForumPostErrors = { title: undefined, text: 'Излишнее цитирование!', other: undefined };

function posted(approved = true): ForumPostOutcome {
    return { status: 'posted', result: { topicId: TOPIC_ID, message: MESSAGE, approved } };
}

describe('ForumPostingService', () => {
    let spectator: SpectatorService<ForumPostingService>;
    let forumService: jest.Mocked<ForumService>;
    let drafts: jest.Mocked<ForumDraftService>;
    let logger: MockLogger;
    let announced: PostedText[];

    const createService = createServiceFactory({
        service: ForumPostingService,
        providers: [
            mockLoggerProvider(),
            mockForumDraftProvider(),
            mockProvider(ForumService),
            mockProvider(NotificationService),
        ],
    });

    beforeEach(() => {
        spectator = createService();
        forumService = spectator.inject(ForumService);
        drafts = spectator.inject(ForumDraftService);
        logger = (spectator.inject(LoggerService) as unknown as MockLoggerService).mockLogger;
        announced = [];
        spectator.service.posted$.subscribe(text => announced.push(text));
    });

    /** Why the forum refused the text; empty when it did not. */
    const reply = (): readonly ForumPostErrors[] => {
        const refusals: ForumPostErrors[] = [];
        spectator.service.reply(TOPIC_ID, 'Ответ', 5).subscribe(errors => refusals.push(errors));
        return refusals;
    };

    it('announces a posted reply and drops its draft', () => {
        forumService.reply.mockReturnValue(of(posted()));

        expect(reply()).toEqual([]);

        expect(forumService.reply).toHaveBeenCalledWith(TOPIC_ID, 'Ответ', 5);
        expect(drafts.discardSent).toHaveBeenCalledWith(TOPIC_ID, 'Ответ');
        expect(announced).toEqual([
            { topicId: TOPIC_ID, text: 'Ответ', edited: false, message: MESSAGE, approved: true },
        ]);
    });

    it('announces a saved edit and drops its draft', () => {
        forumService.editMessage.mockReturnValue(of(posted()));

        spectator.service.edit(CHANGE).subscribe();

        expect(forumService.editMessage).toHaveBeenCalledWith(100, 'Стало');
        expect(drafts.discardSentChange).toHaveBeenCalledWith(CHANGE);
        expect(announced).toEqual([
            { topicId: TOPIC_ID, text: 'Стало', edited: true, message: MESSAGE, approved: true },
        ]);
    });

    it('announces a new topic, which the list beside it does not hold yet', () => {
        const topic = { part: 'common', partId: undefined, title: 'Тема', text: 'Текст' };
        const outcomes: ForumPostOutcome[] = [];
        forumService.createTopic.mockReturnValue(of(posted()));

        spectator.service.startTopic(topic).subscribe(outcome => outcomes.push(outcome));

        expect(forumService.createTopic).toHaveBeenCalledWith(topic);
        expect(outcomes).toEqual([posted()]);
        expect(announced).toEqual([
            { topicId: TOPIC_ID, text: 'Текст', edited: false, message: MESSAGE, approved: true },
        ]);
    });

    it('hands the refusal of a new topic to its form', () => {
        const outcomes: ForumPostOutcome[] = [];
        forumService.createTopic.mockReturnValue(of({ status: 'rejected', errors: REFUSED }));

        spectator.service
            .startTopic({ part: 'common', partId: undefined, title: 'Тема', text: 'Текст' })
            .subscribe(outcome => outcomes.push(outcome));

        expect(outcomes).toEqual([{ status: 'rejected', errors: REFUSED }]);
        expect(announced).toEqual([]);
    });

    it('says that a text waits for a moderator', () => {
        forumService.reply.mockReturnValue(of(posted(false)));

        reply();

        expect(spectator.inject(NotificationService).info).toHaveBeenCalledWith(
            'Сообщение отправлено на модерацию и появится после проверки.',
        );
    });

    it('answers with the reasons of a refusal and keeps the draft', () => {
        forumService.reply.mockReturnValue(of({ status: 'rejected', errors: REFUSED }));

        expect(reply()).toEqual([REFUSED]);

        expect(drafts.discardSent).not.toHaveBeenCalled();
        expect(announced).toEqual([]);
    });

    it('knows which topics have a text on its way', () => {
        const outcome = new Subject<ForumPostOutcome>();
        forumService.reply.mockReturnValue(outcome);
        reply();
        expect([...spectator.service.sendingTopics()]).toEqual([TOPIC_ID]);

        outcome.next(posted());
        outcome.complete();

        expect(spectator.service.sendingTopics().size).toBe(0);
    });

    it('leaves a failure to the error toast, logs it and lets the reader try again', () => {
        const outcome = new Subject<ForumPostOutcome>();
        const failure = new Error('offline');
        forumService.reply.mockReturnValue(outcome);
        const refusals = reply();

        outcome.error(failure);

        expect(refusals).toEqual([]);
        expect(drafts.discardSent).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith('Failed to post a message', failure);
        expect(spectator.service.sendingTopics().size).toBe(0);
    });
});
