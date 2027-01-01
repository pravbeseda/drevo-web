import {
    test,
    expect,
    mockVersionPairs,
    mockVersionPairsNoHistory,
    mockVersionPairsServerError,
    holdVersionPairs,
    mockGlobalHistory,
    mockReviewsList,
    mockReviewsSummary,
    bypassSsr,
} from '../../fixtures';
import { contrastRatio } from '../../helpers/contrast';
import {
    createArticleHistoryItemDto,
    createArticleHistoryResponse,
    createVersionComparisonDto,
} from '../../mocks/articles';
import { DiffPage } from '../../pages/diff.page';
import { HistoryPage } from '../../pages/history.page';
import { LayoutPage } from '../../pages/layout.page';
import { Page } from '@playwright/test';

const VERSION1 = 200;
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const WCAG_AA_TEXT = 4.5;
const OLD_THREE_LINES = 'Первая строка\nВторая строка\nТретья строка';
const DIFF_URL_PATTERN = '**/history/articles/diff/**';

const FIRST_EDIT = { versionId: 1, title: 'Первая правка' };
const SECOND_EDIT = { versionId: 2, title: 'Вторая правка' };

async function mockHistoryOfTwoEdits(page: Page): Promise<void> {
    await mockReviewsSummary(page);
    await mockReviewsList(page);
    await mockGlobalHistory(
        page,
        createArticleHistoryResponse([FIRST_EDIT, SECOND_EDIT].map(edit => createArticleHistoryItemDto(edit))),
    );
}

test.describe('Diff page', () => {
    test('shows version meta for single-version diff', async ({ authenticatedPage: page }) => {
        await mockVersionPairs(page, VERSION1);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();

        await expect(diff.meta).toBeVisible();
        await expect(diff.error).toBeHidden();
    });

    test('shows version meta for two-version diff', async ({ authenticatedPage: page }) => {
        const version2 = 199;
        await mockVersionPairs(page, VERSION1);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${version2}/${VERSION1}`);
        await diff.waitForReady();

        await expect(diff.meta).toBeVisible();
        await expect(diff.error).toBeHidden();
    });

    test('paints the dates of the compared versions in the link colour of the theme', async ({
        authenticatedPage: page,
    }) => {
        await mockVersionPairs(page, VERSION1);
        const diff = new DiffPage(page);
        const layout = new LayoutPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();

        const { '--themed-link-color': linkColor } = await layout.readColors(['--themed-link-color']);

        await expect(diff.versionLinks).toHaveCount(2);
        await expect(diff.versionLinks.first()).toHaveCSS('color', linkColor);
        await expect(diff.versionLinks.last()).toHaveCSS('color', linkColor);
    });

    test('colours the changed words like the JsDiff view, not the whole line', async ({ authenticatedPage: page }) => {
        await mockVersionPairs(page, VERSION1);
        const diff = new DiffPage(page);
        const layout = new LayoutPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();
        const colors = await layout.readColors([
            '--themed-diff-insert-bg',
            '--themed-diff-insert-text',
            '--themed-diff-delete-bg',
        ]);

        await expect(diff.changedLine).toHaveCSS('background-color', TRANSPARENT);
        await expect(diff.changedText).toHaveCSS('background-color', colors['--themed-diff-insert-bg']);
        await expect(diff.deletedText).toHaveCSS('background-color', colors['--themed-diff-delete-bg']);
        await expect(diff.deletedText).toHaveCSS('text-decoration-line', 'line-through');
        await expect(diff.changeMarker).toHaveCSS('background-color', colors['--themed-diff-insert-text']);
    });

    test('tints the old lines shown above the new ones', async ({ authenticatedPage: page }) => {
        await mockVersionPairs(
            page,
            VERSION1,
            createVersionComparisonDto({ content: 'Первая строка\nТретья строка' }, { content: OLD_THREE_LINES }),
        );
        const diff = new DiffPage(page);
        const layout = new LayoutPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();
        const colors = await layout.readColors(['--themed-diff-delete-line-bg', '--themed-diff-delete-line-text']);

        await expect(diff.deletedChunk).toHaveCSS('background-color', colors['--themed-diff-delete-line-bg']);
        await expect(diff.deletedChunk).toHaveCSS('color', colors['--themed-diff-delete-line-text']);
    });

    test('keeps the collapsed lines dark and legible in both views in the dark theme', async ({
        authenticatedPage: page,
    }) => {
        const unchanged = Array.from({ length: 20 }, (_, i) => `Строка ${i + 1}`).join('\n');
        await mockVersionPairs(
            page,
            VERSION1,
            createVersionComparisonDto({ content: `${unchanged}\nНовая` }, { content: `${unchanged}\nСтарая` }),
        );
        await page.addInitScript(() => {
            localStorage.setItem('drevo-theme', 'dark');
        });
        const diff = new DiffPage(page);
        const layout = new LayoutPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();
        await layout.expectDarkTheme();
        const { '--themed-diff-collapsed-bg': background, '--themed-text-secondary': text } = await layout.readColors([
            '--themed-diff-collapsed-bg',
            '--themed-text-secondary',
        ]);
        expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);

        await expect(diff.cmCollapsedLines).toHaveCSS('background-image', 'none');
        await expect(diff.cmCollapsedLines).toHaveCSS('background-color', background);
        await expect(diff.cmCollapsedLines).toHaveCSS('color', text);

        await diff.toggleButton.click();
        await expect(diff.jsDiffCollapsedLines).toHaveCSS('background-color', background);
        await expect(diff.jsDiffCollapsedLines).toHaveCSS('color', text);
    });

    test('toggle button switches diff type label', async ({ authenticatedPage: page }) => {
        await mockVersionPairs(page, VERSION1);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();

        const getLabel = () => diff.toggleButton.getAttribute('aria-label');

        const initialLabel = await getLabel();
        await diff.toggleButton.click();
        await expect(async () => {
            const updatedLabel = await getLabel();
            expect(updatedLabel).not.toBe(initialLabel);
        }).toPass({ timeout: 5000 });
    });

    test('shows error when no previous version exists', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, DIFF_URL_PATTERN);
        await mockVersionPairsNoHistory(page, VERSION1);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();

        await expect(diff.error).toBeVisible();
        await expect(diff.meta).toBeHidden();
    });

    test('shows error on server failure', async ({ authenticatedPage: page }) => {
        await bypassSsr(page, DIFF_URL_PATTERN);
        await mockVersionPairsServerError(page, VERSION1);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${VERSION1}`);
        await diff.waitForReady();

        await expect(diff.error).toBeVisible();
        await expect(diff.meta).toBeHidden();
    });

    test('shows the comparison opened last, whatever the one left before it loaded answers', async ({
        authenticatedPage: page,
    }) => {
        await mockHistoryOfTwoEdits(page);
        await mockVersionPairsNoHistory(page, FIRST_EDIT.versionId);
        await mockVersionPairs(page, SECOND_EDIT.versionId);
        const left = await holdVersionPairs(page, FIRST_EDIT.versionId);
        const opened = await holdVersionPairs(page, SECOND_EDIT.versionId);
        const history = new HistoryPage(page);
        const diff = new DiffPage(page);
        await page.goto('/history/articles');
        await history.waitForReady();

        await history.diffLink(history.historyItemByTitle(FIRST_EDIT.title)).click();
        await expect.poll(() => left.heldCount()).toBe(1);
        await history.diffLink(history.historyItemByTitle(SECOND_EDIT.title)).click();
        await expect.poll(() => opened.heldCount()).toBe(1);
        await left.release();
        await opened.release();
        await diff.waitForReady();

        await expect(diff.meta).toBeVisible();
        await expect(diff.error).toBeHidden();
    });

    test('stays on the comparison when the reader goes back and at once forward', async ({
        authenticatedPage: page,
        isMobile,
    }) => {
        await mockHistoryOfTwoEdits(page);
        await mockVersionPairs(page, FIRST_EDIT.versionId, createVersionComparisonDto({ summary: 'К первой' }));
        await mockVersionPairs(page, SECOND_EDIT.versionId, createVersionComparisonDto({ summary: 'Ко второй' }));
        const layout = new LayoutPage(page);
        const history = new HistoryPage(page);
        const diff = new DiffPage(page);
        await page.goto(`/history/articles/diff/${FIRST_EDIT.versionId}`);
        await diff.waitForReady();
        await layout.openSidebarOnMobile(isMobile);
        await layout.navItem('Изменения').click();
        await history.diffLink(history.historyItemByTitle(SECOND_EDIT.title)).click();
        await expect(diff.meta).toContainText('Ко второй');
        const first = await holdVersionPairs(page, FIRST_EDIT.versionId);

        await page.evaluate(() => window.history.go(-2));
        await expect.poll(() => first.heldCount()).toBe(1);
        await page.evaluate(() => window.history.go(2));

        await expect(page).toHaveURL(`/history/articles/diff/${SECOND_EDIT.versionId}`);
        await expect(diff.meta).toContainText('Ко второй');
    });

    test('shows error for invalid (non-numeric) version ID', async ({ authenticatedPage: page }) => {
        const diff = new DiffPage(page);
        await page.goto('/history/articles/diff/abc');
        await diff.waitForReady();

        await expect(diff.error).toBeVisible();
        await expect(diff.meta).toBeHidden();
    });
});
