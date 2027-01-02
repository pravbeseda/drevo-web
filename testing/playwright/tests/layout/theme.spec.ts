import { test, expect, mockArticleShow } from '../../fixtures';
import { composite, contrastRatio, relativeLuminance } from '../../helpers/contrast';
import { createArticleVersionDto } from '../../mocks/articles';
import { ArticlePage } from '../../pages/article.page';
import { LayoutPage } from '../../pages/layout.page';

const THEME_KEY = 'drevo-theme';
const WCAG_AA_TEXT = 4.5;
// A tint this far from the page reads as a marked cell rather than as the page itself.
const MIN_TINT_CONTRAST = 1.15;

const TEXT = ['--themed-text-primary', '--themed-text-secondary', '--themed-text-muted'];
const SURFACES = ['--themed-primary-bg', '--themed-secondary-bg'];
const PAGE_LINKS = [
    '--themed-link-color',
    '--themed-wiki-existlink',
    '--themed-wiki-newlink',
    '--themed-wiki-note-link',
    '--themed-wiki-external-link',
    '--themed-wiki-verse',
];
const CALENDAR_DAYS = ['--themed-calendar-feast', '--themed-calendar-weekend'];
const OWN_BUBBLE_TEXT = ['--themed-link-color', '--themed-wiki-external-link', '--themed-forum-bubble-own-meta'];
const REMARK_MARKS = ['--themed-remark-mark-bg', '--themed-remark-draft-bg'];
const REMARK_BADGES = ['--themed-remark-mark-line', '--themed-remark-draft-line'];
const AVATAR_TONES = 7;
const AVATAR_BACKGROUNDS = Array.from({ length: AVATAR_TONES }, (_, i) => `--themed-avatar-bg-${i + 1}`);
// Material components paint from these, so they must agree with the app's own tokens.
const MATERIAL_TO_THEMED: readonly (readonly [string, string])[] = [
    ['--mat-sys-surface', '--themed-primary-bg'],
    ['--mat-sys-surface-container-high', '--themed-secondary-bg'],
    ['--mat-sys-on-surface', '--themed-text-primary'],
    ['--mat-sys-outline-variant', '--themed-border-color'],
    ['--mat-sys-primary', '--themed-link-color'],
];

async function expectAvatarInitialsLegible(layout: LayoutPage): Promise<void> {
    const colors = await layout.readColors([...AVATAR_BACKGROUNDS, '--themed-avatar-text']);

    for (const background of AVATAR_BACKGROUNDS) {
        expect(contrastRatio(colors['--themed-avatar-text'], colors[background]), background).toBeGreaterThanOrEqual(
            WCAG_AA_TEXT,
        );
    }
}

/** The words a remark is about are text and links of the article, on a mark of their own. */
async function expectMarkedWordsLegible(layout: LayoutPage): Promise<void> {
    // A footnote's number takes the colour of the text on a mark.
    const words = ['--themed-text-primary', ...PAGE_LINKS.filter(link => link !== '--themed-wiki-note-link')];
    const colors = await layout.readColors([
        ...words,
        ...REMARK_MARKS,
        ...REMARK_BADGES,
        '--themed-remark-badge-text',
        '--themed-primary-bg',
    ]);

    for (const mark of REMARK_MARKS) {
        const background = composite(colors[mark], colors['--themed-primary-bg']);
        expect(contrastRatio(background, colors['--themed-primary-bg']), mark).toBeGreaterThanOrEqual(
            MIN_TINT_CONTRAST,
        );
        for (const word of words) {
            expect(contrastRatio(colors[word], background), `${word} on ${mark}`).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
        }
    }
    for (const badge of REMARK_BADGES) {
        expect(contrastRatio(colors['--themed-remark-badge-text'], colors[badge]), badge).toBeGreaterThanOrEqual(
            WCAG_AA_TEXT,
        );
    }
}

/** A comparison tints the words that changed, and the mark of a remark lies on that tint. */
async function expectMarkedChangesLegible(layout: LayoutPage): Promise<void> {
    const tints = [
        ['--themed-diff-insert-bg'],
        ['--themed-diff-delete-bg'],
        ['--themed-diff-delete-line-bg', '--themed-diff-delete-bg'],
    ];
    const word = '--themed-text-primary';
    const colors = await layout.readColors([...new Set(tints.flat()), ...REMARK_MARKS, word, '--themed-primary-bg']);

    for (const layers of tints) {
        for (const mark of REMARK_MARKS) {
            const background = [...layers, mark].reduce(
                (below, layer) => composite(colors[layer], below),
                colors['--themed-primary-bg'],
            );
            expect(
                contrastRatio(colors[word], background),
                `${word} on ${mark} on ${layers.join(' on ')}`,
            ).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
        }
    }
}

test.describe('Light theme palette', () => {
    let layout: LayoutPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        layout = new LayoutPage(page);
        await page.goto('/');
        await layout.waitForReady();
        await layout.expectLightTheme();
    });

    test('text meets WCAG AA on the page and on panels', async () => {
        const colors = await layout.readColors([...TEXT, ...SURFACES]);

        for (const text of TEXT) {
            for (const surface of SURFACES) {
                expect(contrastRatio(colors[text], colors[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(
                    WCAG_AA_TEXT,
                );
            }
        }
    });

    test('links meet WCAG AA on the page', async () => {
        const colors = await layout.readColors([...PAGE_LINKS, '--themed-primary-bg']);

        for (const link of PAGE_LINKS) {
            expect(contrastRatio(colors[link], colors['--themed-primary-bg']), link).toBeGreaterThanOrEqual(
                WCAG_AA_TEXT,
            );
        }
    });

    test('calendar day numbers meet WCAG AA on the page', async () => {
        const colors = await layout.readColors([...CALENDAR_DAYS, '--themed-primary-bg']);

        for (const day of CALENDAR_DAYS) {
            expect(contrastRatio(colors[day], colors['--themed-primary-bg']), day).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
        }
    });

    test('fast days stand out from the page', async () => {
        const colors = await layout.readColors(['--themed-calendar-fast-bg', '--themed-primary-bg']);
        const page = colors['--themed-primary-bg'];

        expect(contrastRatio(composite(colors['--themed-calendar-fast-bg'], page), page)).toBeGreaterThanOrEqual(
            MIN_TINT_CONTRAST,
        );
    });

    test('links and the timestamp meet WCAG AA in an own forum bubble', async () => {
        const colors = await layout.readColors([...OWN_BUBBLE_TEXT, '--themed-forum-bubble-own-bg']);

        for (const text of OWN_BUBBLE_TEXT) {
            expect(contrastRatio(colors[text], colors['--themed-forum-bubble-own-bg']), text).toBeGreaterThanOrEqual(
                WCAG_AA_TEXT,
            );
        }
    });

    test('the forum feed is no darker than the header', async () => {
        const colors = await layout.readColors(['--themed-forum-feed-bg', '--themed-header-bg']);

        expect(relativeLuminance(colors['--themed-forum-feed-bg'])).toBeGreaterThanOrEqual(
            relativeLuminance(colors['--themed-header-bg']),
        );
    });

    test('forum bubbles stand out from the feed', async () => {
        const bubbles = ['--themed-forum-bubble-bg', '--themed-forum-bubble-own-bg'];
        const colors = await layout.readColors([...bubbles, '--themed-forum-feed-bg']);

        for (const bubble of bubbles) {
            expect(contrastRatio(colors[bubble], colors['--themed-forum-feed-bg']), bubble).toBeGreaterThanOrEqual(
                MIN_TINT_CONTRAST,
            );
        }
    });

    test('the anchored forum message stands out from the feed', async () => {
        const colors = await layout.readColors(['--themed-forum-anchor-bg', '--themed-forum-feed-bg']);
        const feed = colors['--themed-forum-feed-bg'];

        expect(contrastRatio(composite(colors['--themed-forum-anchor-bg'], feed), feed)).toBeGreaterThanOrEqual(
            MIN_TINT_CONTRAST,
        );
    });

    test('words a remark is about meet WCAG AA on their mark', async () => {
        await expectMarkedWordsLegible(layout);
        await expectMarkedChangesLegible(layout);
    });

    test('avatar initials meet WCAG AA on every tone', async () => {
        await expectAvatarInitialsLegible(layout);
    });

    test('Material surfaces follow the themed palette', async () => {
        const colors = await layout.readColors(MATERIAL_TO_THEMED.flat());

        for (const [material, themed] of MATERIAL_TO_THEMED) {
            expect(colors[material], `${material} vs ${themed}`).toBe(colors[themed]);
        }
    });
});

test.describe('Dark theme palette', () => {
    let layout: LayoutPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await page.addInitScript(key => {
            localStorage.setItem(key, 'dark');
        }, THEME_KEY);
        layout = new LayoutPage(page);
        await page.goto('/');
        await layout.waitForReady();
        await layout.expectDarkTheme();
    });

    test('words a remark is about meet WCAG AA on their mark', async () => {
        await expectMarkedWordsLegible(layout);
        await expectMarkedChangesLegible(layout);
    });

    test('avatar initials meet WCAG AA on every tone', async () => {
        await expectAvatarInitialsLegible(layout);
    });
});

test.describe('Theme toggle', () => {
    let layout: LayoutPage;

    test.describe('Toggle', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            layout = new LayoutPage(page);
            await page.goto('/');
            await layout.waitForReady();
        });

        test('applies dark theme on click', async () => {
            await layout.themeToggle.click();
            await layout.expectDarkTheme();
        });

        test('returns to light theme on second click', async () => {
            await layout.themeToggle.click();
            await layout.themeToggle.click();
            await layout.expectLightTheme();
        });
    });

    // Chrome can leave a scroll container painted in the old theme when its background fades (#331).
    test('repaints the page regions at once, without a fade', async ({ authenticatedPage: page }) => {
        const articleId = 1;
        await mockArticleShow(page, articleId, createArticleVersionDto({ articleId }));
        layout = new LayoutPage(page);
        await page.goto(`/articles/${articleId}`);
        // The right sidebar is a page region too, and it shows only once it has actions.
        await new ArticlePage(page).tableOfContentsActionInAnyLayout.waitFor({ state: 'attached' });

        const fades = await layout.recordBackgroundFades();
        await layout.themeToggle.click();
        await layout.expectDarkTheme();
        // `transitionrun` is dispatched a frame after the style change that starts the fade.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

        expect(await fades.jsonValue()).toEqual([]);
    });

    // The inline script in index.html picks the theme; ThemeService only takes it over.
    test.describe('Before the app starts', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            layout = new LayoutPage(page);
            await page.route('**/*.js', route => route.abort());
        });

        test('paints the saved dark theme', async ({ authenticatedPage: page }) => {
            await page.addInitScript(key => {
                localStorage.setItem(key, 'dark');
            }, THEME_KEY);
            await page.goto('/');

            await layout.expectDarkTheme();
        });

        test('prefers the saved theme to the system one', async ({ authenticatedPage: page }) => {
            await page.emulateMedia({ colorScheme: 'dark' });
            await page.addInitScript(key => {
                localStorage.setItem(key, 'light');
            }, THEME_KEY);
            await page.goto('/');

            await layout.expectLightTheme();
        });

        test('follows the system theme when nothing is saved', async ({ authenticatedPage: page }) => {
            await page.emulateMedia({ colorScheme: 'dark' });
            await page.goto('/');

            await layout.expectDarkTheme();
        });
    });

    test.describe('Persistence', () => {
        test('saves dark theme to localStorage', async ({ authenticatedPage: page }) => {
            layout = new LayoutPage(page);
            await page.goto('/');
            await layout.waitForReady();

            await layout.themeToggle.click();
            // ThemeService uses an effect() that is async in zoneless mode.
            // Wait for the DOM class change (same effect) before reading localStorage.
            await layout.expectDarkTheme();

            const value = await page.evaluate(key => localStorage.getItem(key), THEME_KEY);
            expect(value).toBe('dark');
        });

        test('restores dark theme from localStorage', async ({ authenticatedPage: page }) => {
            await page.addInitScript(key => {
                localStorage.setItem(key, 'dark');
            }, THEME_KEY);

            layout = new LayoutPage(page);
            await page.goto('/');
            await layout.waitForReady();

            await layout.expectDarkTheme();
        });

        // The system theme only decides the first visit; there is no theme that follows it (#561).
        test('keeps the theme of the first visit when the system one changes', async ({ authenticatedPage: page }) => {
            await page.emulateMedia({ colorScheme: 'light' });
            layout = new LayoutPage(page);
            await page.goto('/');
            await layout.waitForReady();
            await layout.expectLightTheme();

            await page.emulateMedia({ colorScheme: 'dark' });
            await layout.expectLightTheme();

            await page.reload();
            await layout.waitForReady();
            await layout.expectLightTheme();
        });
    });
});
