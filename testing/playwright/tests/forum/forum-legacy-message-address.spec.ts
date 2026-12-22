import {
    expect,
    mockForumMessageNotFound,
    mockForumMessageServerError,
    mockForumMessageTopicApi,
    mockForumSectionsApi,
    mockForumTopicApi,
    mockForumTopicsApi,
    test,
} from '../../fixtures';
import { getNotification } from '../../helpers/notification';
import {
    createForumMessageDto,
    createForumTopicDto,
    createForumTopicListItemDto,
    createForumTopicListResponse,
    createForumTopicPage,
} from '../../mocks/forum';
import { ForumTopicPage } from '../../pages/forum-topic.page';
import { ForumTopicsPage } from '../../pages/forum-topics.page';

const TOPIC_ID = 7;
const REPLY_ID = 3;
const GONE_MESSAGE_ID = 99;

const MESSAGES = [TOPIC_ID, REPLY_ID].map(id => createForumMessageDto({}, id));

test.describe('Forum legacy message address', () => {
    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockForumSectionsApi(page);
        await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicListItemDto()]));
        await mockForumTopicApi(page, TOPIC_ID, createForumTopicPage(createForumTopicDto({ id: TOPIC_ID }), MESSAGES));
    });

    test('opens the topic of a reply, anchored on the reply', async ({ authenticatedPage: page }) => {
        await mockForumMessageTopicApi(page, REPLY_ID, TOPIC_ID);
        const topic = new ForumTopicPage(page);

        await page.goto(`/forum/${REPLY_ID}`);
        await topic.waitForReady();

        await expect(page).toHaveURL(`/forum/topic/${TOPIC_ID}/${REPLY_ID}`);
        await expect(topic.message(REPLY_ID)).toHaveClass(/message-card--anchored/);
    });

    test('opens a topic addressed by its root message', async ({ authenticatedPage: page }) => {
        await mockForumMessageTopicApi(page, TOPIC_ID, TOPIC_ID);
        const topic = new ForumTopicPage(page);

        await page.goto(`/forum/${TOPIC_ID}`);
        await topic.waitForReady();

        await expect(page).toHaveURL(`/forum/topic/${TOPIC_ID}/${TOPIC_ID}`);
        await expect(topic.message(TOPIC_ID)).toHaveClass(/message-card--anchored/);
    });

    test('reports a message that is gone, leaving the topic of the same id alone', async ({
        authenticatedPage: page,
    }) => {
        await mockForumMessageNotFound(page, GONE_MESSAGE_ID);
        // Topics and messages count their ids apart, so an unrelated topic may have this one.
        await mockForumTopicApi(
            page,
            GONE_MESSAGE_ID,
            createForumTopicPage(createForumTopicDto({ id: GONE_MESSAGE_ID }), MESSAGES),
        );

        await page.goto(`/forum/${GONE_MESSAGE_ID}`);

        const topic = new ForumTopicPage(page);
        await expect(topic.errorTitle).toHaveText('Сообщение не найдено');
        // The API answers 404 for a message awaiting a moderator too.
        await expect(topic.errorMessage).toHaveText(
            'Сообщение не существует, удалено или ещё не проверено модератором.',
        );
        await expect(page).toHaveURL(`/forum/${GONE_MESSAGE_ID}`);
        await expect(page).toHaveTitle(/Сообщение не найдено/);
        await expect(getNotification(page, 'error')).toHaveCount(0);
    });

    test('opens the forum with an error when the lookup fails', async ({ authenticatedPage: page }) => {
        await mockForumMessageServerError(page, REPLY_ID);

        await page.goto(`/forum/${REPLY_ID}`);

        await expect(page).toHaveURL('/forum');
        await expect(new ForumTopicsPage(page).items.first()).toBeVisible();
        await expect(getNotification(page, 'error')).toBeVisible();
    });
});
