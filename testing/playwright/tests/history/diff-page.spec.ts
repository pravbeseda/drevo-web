import {
    test,
    expect,
    mockVersionPairs,
    mockVersionPairsNoHistory,
    mockVersionPairsServerError,
    bypassSsr,
} from '../../fixtures';
import { contrastRatio } from '../../helpers/contrast';
import { createVersionPairsResponse } from '../../mocks/articles';
import { DiffPage } from '../../pages/diff.page';
import { LayoutPage } from '../../pages/layout.page';

const VERSION1 = 200;
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const WCAG_AA_TEXT = 4.5;
const OLD_THREE_LINES = 'Первая строка\nВторая строка\nТретья строка';
const DIFF_URL_PATTERN = '**/history/articles/diff/**';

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
            createVersionPairsResponse({ content: 'Первая строка\nТретья строка' }, { content: OLD_THREE_LINES }),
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
            createVersionPairsResponse({ content: `${unchanged}\nНовая` }, { content: `${unchanged}\nСтарая` }),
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

    test('shows error for invalid (non-numeric) version ID', async ({ authenticatedPage: page }) => {
        const diff = new DiffPage(page);
        await page.goto('/history/articles/diff/abc');
        await diff.waitForReady();

        await expect(diff.error).toBeVisible();
        await expect(diff.meta).toBeHidden();
    });
});
