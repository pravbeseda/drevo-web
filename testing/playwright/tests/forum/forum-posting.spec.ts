import {
    expect,
    mockArticleShow,
    mockForumCreateTopicApi,
    mockForumEditMessageApi,
    mockForumMessageSourceApi,
    mockForumReplyApi,
    mockForumSectionsApi,
    mockForumTopicApi,
    mockForumTopicsApi,
    test,
} from '../../fixtures';
import {
    getConfirmationDialogCancel,
    getConfirmationDialogConfirm,
    getConfirmationDialogTitle,
} from '../../helpers/confirmation-dialog';
import { getNotification } from '../../helpers/notification';
import { mockArticleViewData } from '../../mocks/articles';
import {
    createForumLastMessageDto,
    createForumMessageDto,
    createForumPostedMessageDto,
    createForumTopicDto,
    createForumTopicListResponse,
    createForumTopicPage,
} from '../../mocks/forum';
import { mockUsers } from '../../mocks/users';
import { ArticlePage } from '../../pages/article.page';
import { ForumNewTopicPage } from '../../pages/forum-new-topic.page';
import { ForumTopicPage } from '../../pages/forum-topic.page';
import { ForumTopicsPage } from '../../pages/forum-topics.page';
import { LayoutPage } from '../../pages/layout.page';
import { ForumMessageDto } from '@drevo-web/shared';
import { Page, Request } from '@playwright/test';

const TOPIC_ID = 7;
const OTHER_TOPIC_ID = 8;
const NEW_TOPIC_ID = 43;
const NEW_MESSAGE_ID = 100;
const ARTICLE_ID = 42;
/** Sub-pixel rounding of the refusal's box against the frame's edge. */
const EDGE_TOLERANCE_PX = 1;
/** The share of the window the expanded field takes at least. */
const EXPANDED_SHARE = 0.4;
const TOPIC = createForumTopicDto({ id: TOPIC_ID });
const MESSAGES = [
    createForumMessageDto({ author: { id: 102, name: 'Петров П.П.' } }, 1),
    createForumMessageDto({ author: { id: 103, name: 'Сидоров С.С.' } }, 2),
];
const POSTED_MESSAGE = createForumMessageDto(
    {
        author: { id: mockUsers.authenticated.id, name: mockUsers.authenticated.name },
        html: '<p>Мой ответ</p>',
    },
    NEW_MESSAGE_ID,
);

const TWO_PANES_ONLY = 'Only at desktop width does the list stay beside the topic';
/** Antialiasing at the edge of the cut-out, per colour channel. */
const COLOUR_TOLERANCE = 8;

/** The body of the first such request to a URL the pattern matches — what the form actually sent. */
function nextBody(page: Page, method: 'POST' | 'PATCH', url: RegExp): Promise<unknown> {
    return page
        .waitForRequest((request: Request) => request.method() === method && url.test(request.url()))
        .then(request => request.postDataJSON() as unknown);
}

function nextPost(page: Page, url: RegExp): Promise<unknown> {
    return nextBody(page, 'POST', url);
}

async function openTopic(page: Page, messages: readonly ForumMessageDto[] = MESSAGES): Promise<ForumTopicPage> {
    await mockForumSectionsApi(page);
    await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto({ id: TOPIC_ID })]));
    await mockForumTopicApi(page, TOPIC_ID, createForumTopicPage(TOPIC, messages));
    const topic = new ForumTopicPage(page);
    await page.goto(`/forum/topic/${TOPIC_ID}`);
    await topic.waitForReady();
    return topic;
}

/** Two topics in the list, the first of them open beside it. */
async function openTwoTopics(
    page: Page,
    messages: readonly ForumMessageDto[] = MESSAGES,
): Promise<{ readonly topic: ForumTopicPage; readonly topics: ForumTopicsPage }> {
    await mockForumSectionsApi(page);
    await mockForumTopicsApi(
        page,
        createForumTopicListResponse([
            createForumTopicDto({ id: TOPIC_ID, title: 'Первая тема' }),
            createForumTopicDto({ id: OTHER_TOPIC_ID, title: 'Вторая тема' }),
        ]),
    );
    await mockForumTopicApi(page, TOPIC_ID, createForumTopicPage(TOPIC, messages));
    await mockForumTopicApi(
        page,
        OTHER_TOPIC_ID,
        createForumTopicPage(createForumTopicDto({ id: OTHER_TOPIC_ID }), MESSAGES),
    );
    const topic = new ForumTopicPage(page);
    await page.goto(`/forum/topic/${TOPIC_ID}`);
    await topic.waitForReady();
    return { topic, topics: new ForumTopicsPage(page) };
}

test.describe('Forum posting', () => {
    test.describe('replying in a topic', () => {
        test('answers a message with the ↩ of its card and shows the answer at the end', async ({
            authenticatedPage: page,
        }) => {
            await mockForumReplyApi(
                page,
                TOPIC_ID,
                createForumPostedMessageDto(TOPIC_ID, { ...POSTED_MESSAGE, parentId: 2 }),
            );
            const topic = await openTopic(page);

            await topic.answer(2);
            await expect(topic.composerTargetHeading).toHaveText('Сидоров С.С.');
            await topic.write('Мой ответ');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics\/7\/messages$/);
            await topic.send.click();

            expect(await sent).toEqual({ text: 'Мой ответ', parentId: 2 });
            await expect(topic.message(NEW_MESSAGE_ID)).toBeInViewport();
            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topic.composerText).not.toContainText('Мой ответ');
        });

        test('answers the topic itself when no message is chosen, sending on Ctrl/⌘+Enter', async ({
            authenticatedPage: page,
            isMobile,
        }) => {
            test.skip(isMobile, 'A phone has no Ctrl/⌘+Enter, and CodeMirror drops the modifier of Enter on Android');
            await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE));
            const topic = await openTopic(page);

            await topic.write('Мой ответ');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics\/7\/messages$/);
            await topic.sendByShortcut();

            expect(await sent).toEqual({ text: 'Мой ответ' });
            await expect(topic.message(NEW_MESSAGE_ID)).toBeVisible();
            await expect(topic.replyTo).toHaveCount(0);
        });

        test('marks the request as the API asks, without a CSRF token', async ({ authenticatedPage: page }) => {
            await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE));
            const topic = await openTopic(page);
            await topic.write('Мой ответ');

            const sent = page.waitForRequest(/\/api\/v2\/forum\/topics\/7\/messages$/);
            await topic.send.click();

            const headers = await (await sent).allHeaders();
            expect(headers).toHaveProperty('x-requested-with');
            expect(headers).not.toHaveProperty('x-csrf-token');
        });

        test('shows the answer as the reader’s own, not as somebody else’s', async ({ authenticatedPage: page }) => {
            await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE));
            const topic = await openTopic(page);

            await topic.write('Мой ответ');
            await topic.send.click();

            await expect(topic.message(NEW_MESSAGE_ID)).toBeVisible();
            await expect(topic.messageAuthor(2)).toHaveText('Сидоров С.С.');
            await expect(topic.messageAuthor(NEW_MESSAGE_ID)).toHaveCount(0);
        });

        test('keeps what the reader wrote while the reply was on its way', async ({ authenticatedPage: page }) => {
            await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE));
            let answer: () => void = () => undefined;
            const answered = new Promise<void>(resolve => (answer = resolve));
            await page.route(/\/api\/v2\/forum\/topics\/7\/messages$/, async route => {
                await answered;
                return route.fallback();
            });
            const topic = await openTopic(page);

            await topic.write('Мой ответ');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics\/7\/messages$/);
            await topic.send.click();
            await sent;
            await topic.write(' и ещё');
            answer();

            await expect(topic.message(NEW_MESSAGE_ID)).toBeVisible();
            await expect(topic.composerText).toHaveText('Мой ответ и ещё');
        });

        test.describe('when the topic is closed before the server answers', () => {
            const ANSWERED_TOPIC = createForumTopicDto({
                id: TOPIC_ID,
                title: 'Первая тема',
                lastMessage: createForumLastMessageDto({
                    author: { id: mockUsers.authenticated.id, name: mockUsers.authenticated.name },
                    excerpt: 'Мой ответ',
                }),
            });

            /** A reply sent from a topic the reader then went back from, and what lets the server answer it. */
            async function leaveWhileSending(page: Page): Promise<{
                readonly topic: ForumTopicPage;
                readonly topics: ForumTopicsPage;
                readonly answer: () => void;
            }> {
                await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE));
                let answer: () => void = () => undefined;
                const answered = new Promise<void>(resolve => (answer = resolve));
                await page.route(/\/api\/v2\/forum\/topics\/7\/messages$/, async route => {
                    await answered;
                    return route.fallback();
                });
                await mockForumSectionsApi(page);
                await mockForumTopicsApi(
                    page,
                    createForumTopicListResponse([createForumTopicDto({ id: TOPIC_ID, title: 'Первая тема' })]),
                );
                await mockForumTopicApi(page, TOPIC_ID, createForumTopicPage(TOPIC, MESSAGES));
                const topic = new ForumTopicPage(page);
                const topics = new ForumTopicsPage(page);
                await page.goto('/forum');
                await topics.link('Первая тема').click();
                await topic.waitForReady();

                await topic.write('Мой ответ');
                const sent = nextPost(page, /\/api\/v2\/forum\/topics\/7\/messages$/);
                await topic.send.click();
                await sent;
                await page.goBack();
                await expect(topics.draftBadge('Первая тема')).toBeVisible();
                await mockForumTopicsApi(page, createForumTopicListResponse([ANSWERED_TOPIC]));
                return { topic, topics, answer };
            }

            test('still posts the reply, drops its draft and quotes it in the list', async ({
                authenticatedPage: page,
            }) => {
                const { topics, answer } = await leaveWhileSending(page);

                answer();

                await expect(topics.excerpt('Первая тема')).toHaveText('Вы: Мой ответ');
                await expect(topics.draftBadge('Первая тема')).toHaveCount(0);
            });

            test('does not let the reader send it twice from the topic opened again', async ({
                authenticatedPage: page,
            }) => {
                const { topic, topics, answer } = await leaveWhileSending(page);
                await topics.link('Первая тема').click();
                await expect(topic.composerText).toHaveText('Мой ответ');
                await topic.composerText.click();
                await expect(topic.send).toBeDisabled();

                answer();

                await expect(topic.message(NEW_MESSAGE_ID)).toHaveCount(1);
                await expect(topic.composerText).not.toContainText('Мой ответ');
            });
        });

        test('moves the answered topic to the top of the list and quotes the answer there', async ({
            authenticatedPage: page,
            isMobile,
        }) => {
            test.skip(isMobile, TWO_PANES_ONLY);
            await mockForumReplyApi(page, OTHER_TOPIC_ID, createForumPostedMessageDto(OTHER_TOPIC_ID, POSTED_MESSAGE));
            const { topic, topics } = await openTwoTopics(page);
            await topics.link('Вторая тема').click();
            await expect(page).toHaveURL(new RegExp(`/forum/topic/${OTHER_TOPIC_ID}$`));
            await expect(topics.items.first()).toContainText('Первая тема');
            await mockForumTopicsApi(
                page,
                createForumTopicListResponse([
                    createForumTopicDto({
                        id: OTHER_TOPIC_ID,
                        title: 'Вторая тема',
                        lastMessage: createForumLastMessageDto({
                            author: { id: mockUsers.authenticated.id, name: mockUsers.authenticated.name },
                            excerpt: 'Мой ответ',
                        }),
                    }),
                    createForumTopicDto({ id: TOPIC_ID, title: 'Первая тема' }),
                ]),
            );

            await topic.write('Мой ответ');
            await topic.send.click();

            await expect(topics.items.first()).toContainText('Вторая тема');
            await expect(topics.excerpt('Вторая тема')).toHaveText('Вы: Мой ответ');
            await expect(topics.items).toHaveCount(2);
        });

        test('writes in a field one line high, with no frame or lint column, that grows with the text', async ({
            authenticatedPage: page,
        }) => {
            const topic = await openTopic(page);

            await expect(topic.composerGutter).toBeHidden();
            await expect(topic.composerEditor).toHaveCSS('border-left-width', '0px');
            await expect(topic.composerEditor).toHaveCSS('border-right-width', '0px');
            expect(await topic.composerSpareHeight()).toBe(0);
            const oneLine = await topic.composerHeight();

            await topic.write('Первая строка\nВторая строка');

            expect(await topic.composerSpareHeight()).toBe(0);
            expect(await topic.composerHeight()).toBeGreaterThan(oneLine);
        });

        test('quotes a message from the ⋯ menu of its card', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);

            await topic.quote(1);

            await expect(topic.composerTargetHeading).toHaveText('Петров П.П.');
            await expect(topic.composerText).toContainText('> Сообщение 1');
        });

        test('keeps an unsent reply as the draft of its topic while the reader visits another', async ({
            authenticatedPage: page,
            isMobile,
        }) => {
            test.skip(isMobile, TWO_PANES_ONLY);
            const { topic, topics } = await openTwoTopics(page);

            await topic.write('Мой ответ');
            await topics.link('Вторая тема').click();

            await expect(page).toHaveURL(new RegExp(`/forum/topic/${OTHER_TOPIC_ID}$`));
            await expect(topic.composerText).not.toContainText('Мой ответ');
            await expect(topics.draftBadge('Первая тема')).toBeVisible();
            await expect(topics.draft('Первая тема')).toHaveText('Черновик: Мой ответ');
            await expect(topics.draftBadge('Вторая тема')).toHaveCount(0);

            await topics.link('Первая тема').click();

            await expect(topic.composerText).toHaveText('Мой ответ');
        });

        test('paints the draft badge and label in one colour', async ({ authenticatedPage: page, isMobile }) => {
            test.skip(isMobile, TWO_PANES_ONLY);
            const { topic, topics } = await openTwoTopics(page);
            await topic.write('Мой ответ');
            await topics.link('Вторая тема').click();
            const colors = await new LayoutPage(page).readColors(['--themed-forum-topic-label']);

            await expect(topics.draftBadge('Первая тема')).toHaveCSS(
                'background-color',
                colors['--themed-forum-topic-label'],
            );
            await expect(topics.draftLabel('Первая тема')).toHaveCSS('color', colors['--themed-forum-topic-label']);
        });

        for (const theme of ['light', 'dark']) {
            test(`cuts the draft badge out of the avatar on a hovered and an open row in the ${theme} theme`, async ({
                authenticatedPage: page,
                isMobile,
            }) => {
                test.skip(isMobile, TWO_PANES_ONLY);
                await page.addInitScript(value => localStorage.setItem('drevo-theme', value), theme);
                const { topic, topics } = await openTwoTopics(page);
                await topic.write('Мой ответ');
                await topics.link('Вторая тема').click();
                await expect(topics.draftBadge('Первая тема')).toBeVisible();

                await topics.link('Первая тема').hover();
                expect(await topics.draftBadgeRingMismatch('Первая тема')).toBeLessThanOrEqual(COLOUR_TOLERANCE);

                await topics.link('Первая тема').click();
                await topics.items.last().hover();
                await expect(topics.link('Первая тема')).toHaveAttribute('aria-current', 'page');
                expect(await topics.draftBadgeRingMismatch('Первая тема')).toBeLessThanOrEqual(COLOUR_TOLERANCE);
            });
        }

        test('announces a reply held for a moderator in a toast instead of showing it', async ({
            authenticatedPage: page,
        }) => {
            await mockForumReplyApi(page, TOPIC_ID, createForumPostedMessageDto(TOPIC_ID, POSTED_MESSAGE, false));
            const topic = await openTopic(page);

            await topic.write('Мой ответ');
            await topic.send.click();

            await expect(getNotification(page, 'info')).toContainText('на модерацию');
            await expect(topic.message(NEW_MESSAGE_ID)).toHaveCount(0);
            await expect(topic.composerText).not.toContainText('Мой ответ');
        });

        test('shows why the forum refused a reply and keeps the text', async ({ authenticatedPage: page }) => {
            await mockForumReplyApi(page, TOPIC_ID, { refused: { text: ['Излишнее цитирование!'] } });
            const topic = await openTopic(page);

            await topic.write('> цитата');
            await topic.send.click();

            await expect(topic.composerError).toHaveText('Излишнее цитирование!');
            await expect(topic.composerText).toHaveText('> цитата');
            // Cut into the frame's top edge, and the frame drawn in the refusal's colour.
            expect(await topic.composerErrorOffset()).toBeLessThanOrEqual(EDGE_TOLERANCE_PX);
            const errorColour = await topic.composerError.evaluate(error => getComputedStyle(error).color);
            await expect(topic.composerFrame).toHaveCSS('border-top-color', errorColour);
        });

        test('rests folded to the field alone and unfolds its bar once the field takes focus', async ({
            authenticatedPage: page,
        }) => {
            const topic = await openTopic(page);

            await expect(topic.composerActions).toHaveCount(0);

            await topic.composerText.click();

            await expect(topic.composerActions).toBeVisible();
        });

        test('lets the frame’s rounded corners show through the field', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);

            // An opaque field is square and paints over the frame's curve wherever the inset is smaller than the radius.
            await expect(topic.composerField).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        });

        test('keeps the send button inside the frame on the narrowest phone', async ({ authenticatedPage: page }) => {
            await page.setViewportSize({ width: 320, height: 640 });
            const topic = await openTopic(page);

            await topic.composerText.click();

            const [frame, send] = await Promise.all([topic.composerFrame.boundingBox(), topic.send.boundingBox()]);
            expect(Math.round((send?.x ?? 0) + (send?.width ?? 0))).toBeLessThanOrEqual(
                Math.round((frame?.x ?? 0) + (frame?.width ?? 0)),
            );
        });

        test('puts the cursor in the field once a message is chosen to answer', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);

            await topic.answer(2);

            await expect(topic.composerText).toBeFocused();

            await topic.cancelTarget.click();

            await expect(topic.composerActions).toBeVisible();
            await expect(topic.composerText).toBeFocused();
        });

        test('keeps writing in the field after the reply is cancelled', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);
            await topic.answer(2);
            await topic.composerText.click();

            await topic.cancelTarget.click();

            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topic.composerActions).toBeVisible();
            await expect(topic.composerText).toBeFocused();
        });

        test('expands the empty field from its own button', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);
            await topic.composerText.click();
            const viewport = page.viewportSize();

            await topic.composerExpand.click();

            await expect
                .poll(() => topic.composerHeight())
                .toBeGreaterThanOrEqual((viewport?.height ?? 0) * EXPANDED_SHARE);
        });

        test('expands the field for a long post and shrinks it back', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page);
            await topic.write('Начало длинного поста');
            const viewport = page.viewportSize();

            const expandedHeight = (viewport?.height ?? 0) * EXPANDED_SHARE;

            await topic.composerExpand.click();

            await expect.poll(() => topic.composerHeight()).toBeGreaterThanOrEqual(expandedHeight);
            await expect(topic.composerText).toBeInViewport();

            await topic.composerExpand.click();

            await expect.poll(() => topic.composerHeight()).toBeLessThan(expandedHeight);
        });
    });

    test.describe('editing the last message', () => {
        const OWN_MESSAGE_ID = 3;
        const OWN_MESSAGE = createForumMessageDto(
            {
                author: { id: mockUsers.authenticated.id, name: mockUsers.authenticated.name },
                html: '<p>Встреча в 5</p>',
                editable: true,
            },
            OWN_MESSAGE_ID,
        );
        const EDITED = { ...OWN_MESSAGE, html: '<p>Встреча в 5, у входа</p>' };
        const EDIT_URL = /\/api\/v2\/forum\/messages\/3$/;

        test.beforeEach(({ isMobile }) => {
            test.skip(isMobile, 'A phone has no ↑');
        });

        /** A topic where somebody has written after the reader, and the reader's own message opened with ↑. */
        async function openOwnMessage(page: Page): Promise<ForumTopicPage> {
            const answer = createForumMessageDto({ author: { id: 102, name: 'Петров П.П.' } }, OWN_MESSAGE_ID + 1);
            await mockForumMessageSourceApi(page, OWN_MESSAGE_ID, 'Встреча в 5');
            const topic = await openTopic(page, [...MESSAGES, OWN_MESSAGE, answer]);
            await topic.pressUp();
            await expect(topic.composerTargetHeading).toHaveText('Редактирование');
            await expect(topic.composerText).toHaveText('Встреча в 5');
            return topic;
        }

        test('opens it with the first ↑, saves what is added at its end and shows it in place', async ({
            authenticatedPage: page,
        }) => {
            await mockForumEditMessageApi(page, OWN_MESSAGE_ID, createForumPostedMessageDto(TOPIC_ID, EDITED));
            const topic = await openOwnMessage(page);

            await topic.writeOn(', у входа');
            const sent = nextBody(page, 'PATCH', EDIT_URL);
            await topic.sendByShortcut();

            expect(await sent).toEqual({ text: 'Встреча в 5, у входа' });
            await expect(topic.message(OWN_MESSAGE_ID)).toContainText('Встреча в 5, у входа');
            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topic.composerText).not.toContainText('Встреча');
        });

        test('leaves an untouched message on Esc at once and asks before dropping a change', async ({
            authenticatedPage: page,
        }) => {
            const topic = await openOwnMessage(page);

            await topic.pressEscape();
            await expect(topic.composerTarget).toHaveCount(0);

            await topic.pressUp();
            await expect(topic.composerText).toHaveText('Встреча в 5');
            await topic.writeOn('!');
            await topic.pressEscape();
            await expect(getConfirmationDialogTitle(page)).toHaveText('Отменить редактирование?');
            await getConfirmationDialogCancel(page).click();
            await expect(topic.composerText).toBeFocused();
            await expect(topic.composerText).toHaveText('Встреча в 5!');

            await topic.pressEscape();
            await getConfirmationDialogConfirm(page).click();
            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topic.composerText).not.toContainText('Встреча');
        });

        test('brings an unfinished edit back with its topic, and marks no unsent reply', async ({
            authenticatedPage: page,
        }) => {
            await mockForumMessageSourceApi(page, OWN_MESSAGE_ID, 'Встреча в 5');
            const { topic, topics } = await openTwoTopics(page, [...MESSAGES, OWN_MESSAGE]);
            await topic.pressUp();
            await expect(topic.composerText).toHaveText('Встреча в 5');
            await topic.writeOn(', у входа');

            await topics.link('Вторая тема').click();
            await expect(page).toHaveURL(new RegExp(`/forum/topic/${OTHER_TOPIC_ID}$`));
            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topics.draftBadge('Первая тема')).toHaveCount(0);

            await topics.link('Первая тема').click();
            await expect(topic.composerTargetHeading).toHaveText('Редактирование');
            await expect(topic.composerText).toHaveText('Встреча в 5, у входа');
        });

        test('shows why the forum refused an edit and keeps the text', async ({ authenticatedPage: page }) => {
            await mockForumEditMessageApi(page, OWN_MESSAGE_ID, { refused: { text: ['Излишнее цитирование!'] } });
            const topic = await openOwnMessage(page);

            await topic.writeOn('!');
            await topic.send.click();

            await expect(topic.composerError).toHaveText('Излишнее цитирование!');
            await expect(topic.composerText).toHaveText('Встреча в 5!');
            await expect(topic.message(OWN_MESSAGE_ID)).not.toContainText('Встреча в 5!');
        });
    });

    test.describe('editing from the menu of a message', () => {
        const EDITABLE_ID = 2;
        const EDITABLE = { ...MESSAGES[1], editable: true };
        const EDITED = { ...EDITABLE, html: '<p>Исправлено</p>' };

        test('edits a message in the middle of the topic and brings the started reply back', async ({
            authenticatedPage: page,
        }) => {
            const last = createForumMessageDto({ author: { id: 102, name: 'Петров П.П.' } }, EDITABLE_ID + 1);
            await mockForumMessageSourceApi(page, EDITABLE_ID, 'Исправ');
            await mockForumEditMessageApi(page, EDITABLE_ID, createForumPostedMessageDto(TOPIC_ID, EDITED));
            const topic = await openTopic(page, [MESSAGES[0], EDITABLE, last]);
            await topic.write('Начатый ответ');

            await topic.edit(EDITABLE_ID);
            await expect(topic.composerTargetHeading).toHaveText('Редактирование');
            await expect(topic.composerText).toHaveText('Исправ');
            await expect(topic.composerText).toBeFocused();
            await topic.writeOn('лено');
            const sent = nextBody(page, 'PATCH', /\/api\/v2\/forum\/messages\/2$/);
            await topic.send.click();

            expect(await sent).toEqual({ text: 'Исправлено' });
            await expect(topic.message(EDITABLE_ID)).toContainText('Исправлено');
            await expect(topic.composerTarget).toHaveCount(0);
            await expect(topic.composerText).toHaveText('Начатый ответ');
        });

        test('offers no edit of a message the server keeps from the reader', async ({ authenticatedPage: page }) => {
            const topic = await openTopic(page, [MESSAGES[0], EDITABLE]);

            await topic.openMenu(1);

            await expect(topic.menuEdit).toHaveCount(0);
        });
    });

    test.describe('starting a topic', () => {
        test('starts a topic in the section the list shows and opens it beside the list', async ({
            authenticatedPage: page,
        }) => {
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            await mockForumCreateTopicApi(page, createForumPostedMessageDto(NEW_TOPIC_ID, POSTED_MESSAGE));
            await mockForumTopicApi(
                page,
                NEW_TOPIC_ID,
                createForumTopicPage(createForumTopicDto({ id: NEW_TOPIC_ID, title: 'Новая тема о храме' }), [
                    POSTED_MESSAGE,
                ]),
            );
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common');
            await form.start.click();
            await form.waitForReady();

            await expect(form.sectionOption('common')).toHaveClass(/mat-button-toggle-checked/);
            await form.fill('Новая тема о храме', 'Первое сообщение');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics$/);
            await form.submit.click();

            expect(await sent).toEqual({ section: 'common', title: 'Новая тема о храме', text: 'Первое сообщение' });
            await expect(page).toHaveURL(new RegExp(`/forum/common/topic/${NEW_TOPIC_ID}$`));
            await expect(new ForumTopicPage(page).title).toHaveText('Новая тема о храме');
        });

        test('opens a topic moved to another section in that section’s list', async ({ authenticatedPage: page }) => {
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            await mockForumCreateTopicApi(page, createForumPostedMessageDto(NEW_TOPIC_ID, POSTED_MESSAGE));
            await mockForumTopicApi(
                page,
                NEW_TOPIC_ID,
                createForumTopicPage(createForumTopicDto({ id: NEW_TOPIC_ID }), [POSTED_MESSAGE]),
            );
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common/new');
            await form.waitForReady();

            await form.pickSection('Обсуждение новостей');
            await form.fill('Тема', 'Текст');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics$/);
            await form.submit.click();

            expect(await sent).toEqual(expect.objectContaining({ section: 'news' }));
            await expect(page).toHaveURL(new RegExp(`/forum/news/topic/${NEW_TOPIC_ID}$`));
        });

        test('fills the panel down to the bottom on a phone', async ({ authenticatedPage: page }) => {
            await page.setViewportSize({ width: 390, height: 844 });
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common/new');
            await form.waitForReady();

            expect(await new ForumTopicsPage(page).gapBelow(form.actions)).toBe(0);
        });

        test('writes the text with no frame or lint column', async ({ authenticatedPage: page }) => {
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common/new');
            await form.waitForReady();

            await expect(form.text).toBeVisible();
            await expect(form.gutter).toBeHidden();
            await expect(form.editor).toHaveCSS('border-left-width', '0px');
            await expect(form.editor).toHaveCSS('border-right-width', '0px');
        });

        test('keeps the section picker inside its row on a narrow phone', async ({ authenticatedPage: page }) => {
            await page.setViewportSize({ width: 360, height: 780 });
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common/new');
            await form.waitForReady();

            expect(await new ForumTopicsPage(page).panelScrollsSideways()).toBe(false);
        });

        test('asks for the section among every section', async ({ authenticatedPage: page }) => {
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            await mockForumCreateTopicApi(page, createForumPostedMessageDto(NEW_TOPIC_ID, POSTED_MESSAGE, false));
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/new');
            await form.waitForReady();

            await form.pickSection('Обсуждение новостей');
            await form.fill('Тема', 'Текст');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics$/);
            await form.submit.click();

            expect(await sent).toEqual(expect.objectContaining({ section: 'news' }));
            await expect(getNotification(page, 'info')).toContainText('на модерацию');
        });

        test('shows a refusal under its field', async ({ authenticatedPage: page }) => {
            await mockForumSectionsApi(page);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            await mockForumCreateTopicApi(page, { refused: { title: ['Заголовок слишком короткий'] } });
            const form = new ForumNewTopicPage(page);
            await page.goto('/forum/common/new');
            await form.waitForReady();

            await form.fill('Т', 'Текст');
            await form.submit.click();

            await expect(form.titleError).toHaveText('Заголовок слишком короткий');
        });

        test('binds a topic started from an article to that article', async ({ authenticatedPage: page }) => {
            await mockArticleShow(page, ARTICLE_ID, mockArticleViewData.single);
            await mockForumTopicsApi(page, createForumTopicListResponse([createForumTopicDto()]));
            await mockForumCreateTopicApi(page, createForumPostedMessageDto(NEW_TOPIC_ID, POSTED_MESSAGE));
            await mockForumTopicApi(
                page,
                NEW_TOPIC_ID,
                createForumTopicPage(createForumTopicDto({ id: NEW_TOPIC_ID }), [POSTED_MESSAGE]),
            );
            const article = new ArticlePage(page);
            const form = new ForumNewTopicPage(page);
            await page.goto(`/articles/${ARTICLE_ID}/forum`);
            await article.waitForReady();

            await form.start.click();
            await form.waitForReady();
            await expect(form.owner).toBeVisible();
            await expect(form.section).toHaveCount(0);
            await form.fill('Вопрос по статье', 'Текст');
            const sent = nextPost(page, /\/api\/v2\/forum\/topics$/);
            await form.submit.click();

            expect(await sent).toEqual(expect.objectContaining({ section: 'articles', articleId: ARTICLE_ID }));
            await expect(page).toHaveURL(new RegExp(`/articles/${ARTICLE_ID}/forum/topic/${NEW_TOPIC_ID}$`));
        });
    });
});
