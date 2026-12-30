import {
    expect,
    mockAuthApi,
    mockForumDeleteMessageApi,
    mockForumSectionsApi,
    mockForumTopicApi,
    mockForumTopicsPagedApi,
    test,
} from '../../fixtures';
import {
    getConfirmationDialogCancel,
    getConfirmationDialogConfirm,
    getConfirmationDialogTitle,
} from '../../helpers/confirmation-dialog';
import { getNotification } from '../../helpers/notification';
import {
    createForumMessageDto,
    createForumTopicDto,
    createForumTopicListResponse,
    createForumTopicPage,
} from '../../mocks/forum';
import { mockUsers } from '../../mocks/users';
import { ForumTopicPage } from '../../pages/forum-topic.page';
import { ForumTopicsPage } from '../../pages/forum-topics.page';
import { Page, Request } from '@playwright/test';

const TOPIC_ID = 7;
const TOPIC = createForumTopicDto({ id: TOPIC_ID, title: 'Первая тема' });
const OTHER_TOPIC = createForumTopicDto({ id: 8, title: 'Вторая тема' });
const MESSAGES = [
    createForumMessageDto({ author: { id: 102, name: 'Петров П.П.' } }, 1),
    createForumMessageDto({ author: { id: 103, name: 'Сидоров С.С.' } }, 2),
    createForumMessageDto({ author: { id: 102, name: 'Петров П.П.' }, parentId: 2 }, 3),
];

/** The first request to delete a message, whichever one it is. */
function nextDeletion(page: Page): Promise<string> {
    return page
        .waitForRequest((request: Request) => request.method() === 'DELETE')
        .then(request => new URL(request.url()).pathname);
}

test.describe('Forum moderation', () => {
    let topics = [TOPIC, OTHER_TOPIC];

    /** The topic, open for a moderator beside a list that names whatever `topics` holds when it is asked. */
    async function openAsModerator(page: Page): Promise<ForumTopicPage> {
        await mockAuthApi(page, mockUsers.moderator);
        await mockForumSectionsApi(page);
        await mockForumTopicsPagedApi(page, () => createForumTopicListResponse(topics));
        await mockForumTopicApi(page, TOPIC_ID, createForumTopicPage(TOPIC, MESSAGES));
        const topic = new ForumTopicPage(page);
        await page.goto(`/forum/topic/${TOPIC_ID}`);
        await topic.waitForReady();
        return topic;
    }

    test.beforeEach(() => {
        topics = [TOPIC, OTHER_TOPIC];
    });

    test('deletes a message once the moderator confirms it', async ({ page }) => {
        await mockForumDeleteMessageApi(page, 2);
        const topic = await openAsModerator(page);

        await topic.delete(2);
        await expect(getConfirmationDialogTitle(page)).toHaveText('Удалить сообщение?');
        await getConfirmationDialogCancel(page).click();
        await expect(getConfirmationDialogTitle(page)).toHaveCount(0);
        await expect(topic.message(2)).toBeVisible();

        await topic.delete(2);
        const deletion = nextDeletion(page);
        await getConfirmationDialogConfirm(page).click();

        expect(await deletion).toBe('/api/v2/forum/messages/2');
        await expect(topic.message(2)).toHaveCount(0);
        await expect(topic.message(1)).toBeVisible();
        await expect(topic.replyTo).toHaveCount(0);
        await expect(getNotification(page, 'success')).toContainText('Сообщение удалено');
    });

    test('returns to the list, without the topic, once its first message is deleted', async ({ page }) => {
        await mockForumDeleteMessageApi(page, 1);
        const topic = await openAsModerator(page);

        await topic.delete(1);
        await expect(getConfirmationDialogTitle(page)).toHaveText('Удалить всю тему?');
        topics = [OTHER_TOPIC];
        const deletion = nextDeletion(page);
        await getConfirmationDialogConfirm(page).click();

        expect(await deletion).toBe('/api/v2/forum/messages/1');
        await expect(page).toHaveURL(/\/forum$/);
        const list = new ForumTopicsPage(page);
        await expect(list.title('Вторая тема')).toBeVisible();
        await expect(list.title('Первая тема')).toHaveCount(0);
        await expect(getNotification(page, 'success')).toContainText('Тема удалена');
    });
});
