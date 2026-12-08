import { Locator, Page } from '@playwright/test';
import {
    test,
    expect,
    mockAuthApi,
    mockReviewSet,
    mockReviewsList,
    mockReviewsListError,
    mockVersionPairs,
    bypassSsr,
} from '../../fixtures';
import { mockUsers } from '../../mocks';
import { createVersionPairsResponse } from '../../mocks/articles';
import { DiffPage } from '../../pages/diff.page';
import { ModerationSheetPage } from '../../pages/moderation-sheet.page';
import { ReviewBlockPage } from '../../pages/review-block.page';
import { ApprovalStatus, ReviewDto, ReviewStatus, User, VersionForDiffDto } from '@drevo-web/shared';

const VERSION = 200;
const FILLER = Array.from({ length: 8 }, (_, i) => `Неизменная строка ${i + 1}.`).join('\n');
// Line 1 is unchanged and far enough from the edit to be collapsed; lines 10 and 11 are new.
const PREVIOUS = `Старый ихний дом.\n${FILLER}\nПрежняя строка.`;
const CURRENT = `Старый ихний дом.\n${FILLER}\nОн в течении года жил в Хотькове.\nБратья поставили келью и и церковь.`;

const JEV_URL = 'https://openrouter.ai/api/v1/systemone';

/** Answers Jev's spelling question with a typo for the line about Хотьково, and clean for every other line. */
async function mockJev(page: Page): Promise<string[]> {
    const states: string[] = [];
    await page.route(JEV_URL, async route => {
        const { state } = route.request().postDataJSON() as { state: string };
        states.push(state);
        const typo = state.includes('Хотькове') ? 0.9 : 0.02;
        await route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            json: {
                model: 'typesafe/jev-1.14',
                answers: {
                    spelling: {
                        type: 'choice',
                        choice: typo > 0.5 ? 'typo' : 'none',
                        confidence: 0.9,
                        probabilities: { none: 1 - typo, typo, spelling: 0 },
                    },
                },
            },
        });
    });
    return states;
}

const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** Haiku finds «в течении» in whatever it is asked about; Luna finds nothing. */
async function mockChat(page: Page): Promise<void> {
    await page.route(CHAT_URL, async route => {
        const { model } = route.request().postDataJSON() as { model: string };
        const errors = model.startsWith('anthropic/')
            ? [{ quote: 'в течении', suggestion: 'в течение', explanation: 'О времени пишется с «е»' }]
            : [];
        await route.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            json: { choices: [{ message: { content: JSON.stringify({ errors }) } }] },
        });
    });
}

/** The lowest edge of anything drawn inside the element, overflow included. */
function contentBottom(locator: Locator): Promise<number> {
    return locator.evaluate(el =>
        Math.max(...Array.from(el.querySelectorAll('*'), child => child.getBoundingClientRect().bottom)),
    );
}

interface Box {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

async function boxOf(locator: Locator): Promise<Box> {
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

async function top(locator: Locator): Promise<number> {
    return (await boxOf(locator)).y;
}

/** Opens the diff of the version and the moderation sheet over it. */
async function openSheet(
    page: Page,
    user: User = mockUsers.moderator,
    current: Partial<VersionForDiffDto> = {},
): Promise<{ diff: DiffPage; sheet: ModerationSheetPage }> {
    await bypassSsr(page, '**/history/articles/diff/**');
    await mockAuthApi(page, user);
    await mockVersionPairs(
        page,
        VERSION,
        createVersionPairsResponse({ content: CURRENT, ...current }, { content: PREVIOUS }),
    );
    const diff = new DiffPage(page);
    const sheet = new ModerationSheetPage(page);
    await page.goto(`/history/articles/diff/${VERSION}`);
    await diff.waitForReady();
    await diff.openMobileMenu();
    await diff.moderationAction.click();
    await sheet.waitForReady();
    return { diff, sheet };
}

test.describe('Moderation sheet', () => {
    let diff: DiffPage;
    let sheet: ModerationSheetPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockReviewsList(page, []);
        ({ diff, sheet } = await openSheet(page));
    });

    test.describe('on a wide screen', () => {
        const viewport = { width: 1440, height: 900 };
        test.use({ viewport });

        test('covers the whole screen', async () => {
            const head = await boxOf(sheet.head);
            const decision = await boxOf(sheet.decisionPane);

            expect(head).toMatchObject({ x: 0, y: 0, width: viewport.width });
            expect(decision.x + decision.width).toBe(viewport.width);
            expect(decision.y + decision.height).toBe(viewport.height);
        });

        test('names the page in its head, above the compared versions', async () => {
            await expect(sheet.title).toHaveText('Тестовая статья');
            const title = await boxOf(sheet.title);
            expect(title.y + title.height).toBeLessThanOrEqual(await top(sheet.versionLinks.first()));
        });

        test('names the compared versions in its head, each opening in a new tab', async () => {
            await expect(sheet.versionLinks).toHaveCount(2);
            await expect(sheet.versionLinks.first()).toHaveAttribute('href', `/articles/42/version/${VERSION - 1}`);
            await expect(sheet.versionLinks.last()).toHaveAttribute('href', `/articles/42/version/${VERSION}`);
            await expect(sheet.versionLinks.first()).toHaveAttribute('target', '_blank');
            await expect(sheet.versionLinks.last()).toHaveAttribute('target', '_blank');
        });

        test('shows the text beside the decision', async () => {
            await expect(sheet.editor).toBeVisible();
            await expect(sheet.verdict).toHaveText('Не проверено');
            await expect(sheet.mode('side-by-side')).toBeVisible();
        });

        test('checks the whole text and marks the findings in it', async () => {
            await sheet.checkWholeText.click();

            await expect(sheet.verdict).toHaveText('Серьёзные замечания');
            await expect(sheet.findings).toHaveCount(3);
            await expect(sheet.marks.first()).toBeVisible();
        });

        test('checks only the changed lines', async () => {
            await sheet.checkChanges.click();

            await expect(sheet.findings).toHaveCount(2);
        });

        test('adds a finding to the comment', async () => {
            await sheet.checkWholeText.click();
            await sheet.addToComment(1).click();

            await expect(sheet.comment).toHaveValue(/^Прошу исправить:\nСтрока 10: «в течении» → «в течение»/);
        });

        test('draws the diff with the chosen engine and keeps it for the next sheet', async () => {
            await sheet.engine('js-diff').click();
            await sheet.checkWholeText.click();
            await sheet.showInText(0).click();

            await expect(sheet.focusedMark).toBeInViewport();

            await sheet.closeButton.click();
            await diff.openMobileMenu();
            await diff.moderationAction.click();
            await sheet.waitForReady();

            await expect(sheet.engineRadio('js-diff')).toBeChecked();
        });

        test('shows a finding among collapsed unchanged lines', async () => {
            await sheet.checkWholeText.click();
            await sheet.showInText(0).click();

            await expect(sheet.focusedMark).toHaveText('ихний');
            await expect(sheet.focusedMark).toBeInViewport();
        });

        test('asks nothing of the AI without a key', async ({ authenticatedPage: page }) => {
            const states = await mockJev(page);

            await sheet.checkChanges.click();

            await expect(sheet.findings).toHaveCount(2);
            await expect(sheet.aiToggle).toHaveText('Подключить ИИ');
            await expect(sheet.aiProgress).toBeHidden();
            expect(states).toEqual([]);
        });

        test('adds the AI findings to the cards once a key is saved', async ({ authenticatedPage: page }) => {
            const states = await mockJev(page);

            await sheet.connectAi('sk-or-test');
            await expect(sheet.aiToggle).toHaveText('ИИ');
            await sheet.checkChanges.click();

            await expect(sheet.aiProgress).toHaveText('ИИ: 2 из 2');
            await expect(sheet.findings).toHaveCount(3);
            await expect(sheet.findings.filter({ hasText: 'ИИ · 90 %' })).toContainText('Опечатка');
            expect(states).toHaveLength(2);
            expect(states).toEqual(
                expect.arrayContaining(['Он в течении года жил в Хотькове.', 'Братья поставили келью и и церковь.']),
            );
        });

        test('asks Haiku and Luna where the problem of an AI card is', async ({ authenticatedPage: page }) => {
            await mockJev(page);
            await mockChat(page);
            await sheet.connectAi('sk-or-test');
            await sheet.checkChanges.click();
            await expect(sheet.aiProgress).toHaveText('ИИ: 2 из 2');

            await sheet.aiLocate('haiku').click();
            await sheet.aiLocate('luna').click();

            await expect(sheet.aiAnswers).toHaveCount(2);
            await expect(sheet.aiAnswers.first()).toContainText('в течение');
            await expect(sheet.aiAnswers.last()).toContainText('Luna: ошибки нет');
            await sheet.aiFragment(0).click();
            await expect(sheet.focusedMark).toHaveText('в течении');
        });

        test('applies a raised threshold without asking for the key again', async ({ authenticatedPage: page }) => {
            await mockJev(page);
            await sheet.connectAi('sk-or-test');

            await sheet.aiToggle.click();
            await sheet.aiFindingThreshold.fill('95');
            await sheet.aiSave.click();
            await sheet.checkChanges.click();

            await expect(sheet.aiProgress).toHaveText('ИИ: 2 из 2');
            await expect(sheet.findings.last()).toContainText('ИИ · 90 %');
            await expect(sheet.findings.last()).toContainText('Возможно: опечатка');
        });

        test('keeps the texts of the AI form from running into the fields below', async ({
            authenticatedPage: page,
        }) => {
            await mockJev(page);
            await sheet.connectAi('sk-or-test');

            await sheet.aiToggle.click();

            expect(await contentBottom(sheet.aiKeyField)).toBeLessThanOrEqual(await top(sheet.aiThresholds));
            expect(await contentBottom(sheet.aiThresholds)).toBeLessThanOrEqual(await top(sheet.aiSave));
        });

        test('keeps the marks in the source view, without the diff', async () => {
            await sheet.checkWholeText.click();
            await sheet.mode('source').click();

            await expect(sheet.deletedChunks).toHaveCount(0);
            await expect(sheet.marks).toHaveCount(3);
        });
    });

    test.describe('on a phone', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        test('opens on the decision and switches to the text to show a finding', async () => {
            await expect(sheet.textPane).toBeHidden();
            await expect(sheet.decisionPane).toBeVisible();

            await sheet.checkWholeText.click();
            await sheet.showInText(2).click();

            await expect(sheet.decisionPane).toBeHidden();
            await expect(sheet.focusedMark).toHaveText('и и');
            await expect(sheet.mode('side-by-side')).toBeHidden();

            await sheet.decisionTab.click();
            await expect(sheet.findings).toHaveCount(3);
        });
    });
});

test.describe('Moderation sheet reviews', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    const reviewingModerator: User = { ...mockUsers.moderator, isReviewer: true };
    const saved: ReviewDto = {
        reviewer: 'Пётр',
        status: ReviewStatus.Suggest,
        statusLabel: 'Нужны правки',
        comment: 'Опечатка во втором абзаце',
        updatedAt: '2025-01-02T10:00:00',
    };
    const mine: ReviewDto = {
        reviewer: reviewingModerator.name,
        status: ReviewStatus.Approve,
        statusLabel: 'Одобряю',
        comment: 'Согласен',
        updatedAt: '2025-01-02T11:00:00',
    };

    test('keeps the reviews to one line above the text until they are opened', async ({ authenticatedPage: page }) => {
        await mockReviewsList(page, [saved]);
        const { sheet } = await openSheet(page, reviewingModerator, { approved: ApprovalStatus.Pending });

        await expect(sheet.reviews.toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(sheet.reviews.commentCount).toHaveText('1');
        await expect(sheet.reviews.comments).toHaveCount(0);
        await expect(sheet.reviews.form).toBeHidden();
        const closedBottom = await contentBottom(sheet.reviews.block);
        expect(closedBottom).toBeLessThanOrEqual(await top(sheet.editor));

        await sheet.reviews.toggle.click();

        await expect(sheet.reviews.toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(sheet.reviews.comments).toHaveCount(1);
        await expect(sheet.reviews.form).toBeVisible();
        expect(await contentBottom(sheet.reviews.block)).toBeGreaterThan(closedBottom);
        expect(await contentBottom(sheet.reviews.block)).toBeLessThanOrEqual(await top(sheet.editor));

        await sheet.reviews.toggle.click();

        await expect(sheet.reviews.comments).toHaveCount(0);
    });

    test('tells a moderator who cannot vote that the reviews failed to load', async ({ authenticatedPage: page }) => {
        await mockReviewsListError(page);
        const { sheet } = await openSheet(page);

        await expect(sheet.reviews.loadFailedMark).toBeVisible();
        await expect(sheet.reviews.loadError).toBeHidden();

        await sheet.reviews.toggle.click();

        await expect(sheet.reviews.loadError).toBeVisible();
        await expect(sheet.reviews.form).toBeHidden();
    });

    test('shares a vote left in the sheet with the page under it', async ({ authenticatedPage: page }) => {
        await mockReviewsList(page, [saved]);
        await mockReviewSet(page, [saved, mine]);
        const { sheet } = await openSheet(page, reviewingModerator, { approved: ApprovalStatus.Pending });

        await sheet.reviews.toggle.click();
        await sheet.reviews.selectStatus(ReviewStatus.Approve);
        await sheet.reviews.writeComment(mine.comment);
        await sheet.reviews.saveButton.click();
        await expect(sheet.reviews.comments).toHaveCount(2);
        await expect(sheet.reviews.commentCount).toHaveText('2');

        await sheet.closeButton.click();
        await expect(new ReviewBlockPage(page).comments).toHaveCount(2);
    });
});

test.describe('Moderation sheet head on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    const LONG_TITLE = 'Сергий Радонежский, преподобный, игумен земли Русской и всея России чудотворец';

    test('cuts a long page name to one line, clear of the versions and the close button', async ({
        authenticatedPage: page,
    }) => {
        await mockReviewsList(page, []);
        const { sheet } = await openSheet(page, mockUsers.moderator, { title: LONG_TITLE });

        await expect(sheet.title).toHaveText(LONG_TITLE);
        // A name wider than its box that did not grow a second line was cut, not wrapped.
        expect(await sheet.title.evaluate(title => title.scrollWidth > title.clientWidth)).toBe(true);
        const title = await boxOf(sheet.title);
        const versions = await boxOf(sheet.versionLinks.first());
        const close = await boxOf(sheet.closeButton);
        expect(title.height).toBeLessThan(versions.height * 2);
        expect(title.y + title.height).toBeLessThanOrEqual(versions.y);
        expect(title.x + title.width).toBeLessThanOrEqual(close.x);
    });
});
