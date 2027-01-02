import {
    test,
    expect,
    bypassSsr,
    mockArticleShow,
    mockArticleVersion,
    mockAuthApi,
    mockRemarks,
    mockReviewsList,
    mockVersionPairs,
    RemarkRequests,
    turnRemarksOn,
} from '../../fixtures';
import {
    comparedTexts,
    createArticleVersionDto,
    createRemarkDto,
    createRemarkListDto,
    createVersionComparisonDto,
    mockUsers,
} from '../../mocks';
import { DiffPage } from '../../pages/diff.page';
import { LayoutPage } from '../../pages/layout.page';
import { RemarksPage } from '../../pages/remarks.page';
import { RemarkDto } from '@drevo-web/shared';
import { Locator, Page } from '@playwright/test';

const ARTICLE = 42;
const OLDER = 199;
const NEWER = 200;
const DIFF_URL = `/history/articles/diff/${NEWER}`;
const LAPTOP = { width: 1440, height: 900 };
const DESKTOP = { width: 1800, height: 1000 };
const NARROW = { width: 390, height: 800 };
const { older, newer } = comparedTexts;

interface Place {
    readonly versionId: number;
    readonly from: number;
    readonly to: number;
}

function placeOf(versionId: number, words: string): Place {
    const from = (versionId === OLDER ? older : newer).indexOf(words);
    return { versionId, from, to: from + words.length };
}

function remarkOn(versionId: number, words: string, overrides: Partial<RemarkDto> = {}, index = 1): RemarkDto {
    return createRemarkDto(
        { versionId: NEWER, quote: { text: words, place: placeOf(versionId, words) }, ...overrides },
        index,
    );
}

interface View {
    /** From the view the page opens with. */
    readonly show: (diff: DiffPage) => Promise<void>;
    readonly newerText: (diff: DiffPage) => Locator;
}

const ONE_COLUMN: View = { show: () => Promise.resolve(), newerText: diff => diff.texts };
const SIDE_BY_SIDE: View = { show: diff => diff.showSideBySide(), newerText: diff => diff.newerColumn };
const JS_DIFF: View = { show: diff => diff.showJsDiff(), newerText: diff => diff.texts };

const VIEWS: readonly (readonly [string, View])[] = [
    ['CodeMirror in one column', ONE_COLUMN],
    ['CodeMirror side by side', SIDE_BY_SIDE],
    ['JsDiff', JS_DIFF],
];

test.describe('Remarks in the comparison of versions', () => {
    let diff: DiffPage;
    let remarks: RemarksPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await bypassSsr(page, '**/history/**');
        await mockAuthApi(page, mockUsers.reviewer);
        await mockReviewsList(page);
        await mockVersionPairs(
            page,
            NEWER,
            createVersionComparisonDto(
                { versionId: NEWER, content: newer, moderation: 'pending' },
                { versionId: OLDER, content: older },
            ),
        );
        await turnRemarksOn(page);
        await page.setViewportSize(LAPTOP);
        diff = new DiffPage(page);
        remarks = new RemarksPage(page, diff.texts);
    });

    async function open(page: Page, list = createRemarkListDto(), view = JS_DIFF): Promise<RemarkRequests> {
        const requests = await mockRemarks(page, list);
        await page.goto(DIFF_URL);
        await remarks.waitForReady();
        await view.show(diff);
        return requests;
    }

    async function writeAbout(first: string, last: string, text: string): Promise<void> {
        await remarks.chooseWords(first, last);
        await remarks.writeAboutWordsButton.click();
        await remarks.draftText(0).fill(text);
        await remarks.publishDraft(0);
        await expect(remarks.card(text)).toBeVisible();
    }

    for (const [name, view] of VIEWS) {
        test(`a reviewer writes about words of the newer text in ${name}`, async ({ authenticatedPage: page }) => {
            const requests = await open(page, undefined, view);
            const text = new RemarksPage(page, view.newerText(diff));

            await text.chooseWords('построили', 'построили');
            await expect(remarks.chosenWords).toHaveText('Выделено: «построили»');
            await remarks.writeAboutWordsButton.click();
            await expect(remarks.draftText(0)).toBeFocused();
            await expect(remarks.badges).toHaveAttribute('data-label', 'черновик');
            await remarks.draftText(0).fill('Кто построил?');
            await remarks.publishDraft(0);

            await expect(remarks.card('Кто построил?')).toContainText('построили');
            await expect(remarks.badges).toHaveAttribute('data-label', '1');
            await expect(remarks.marks).toHaveText('построили');
            expect(requests.written).toEqual([
                {
                    text: 'Кто построил?',
                    versionId: NEWER,
                    quote: { text: 'построили', place: placeOf(NEWER, 'построили') },
                },
            ]);
        });

        test(`a reviewer writes about a word the edit removed in ${name}`, async ({ authenticatedPage: page }) => {
            const requests = await open(page, undefined, view);

            await writeAbout('старой', 'старой', 'Верните');

            expect(requests.written[0].quote).toEqual({ text: 'старой', place: placeOf(OLDER, 'старой') });
            await expect(remarks.marks).toHaveText('старой');
            await expect(remarks.badges).toHaveCount(1);
        });

        test(`a card leads to words in the folded lines, and the badge back to it, in ${name}`, async ({
            authenticatedPage: page,
        }) => {
            const many = Array.from({ length: 12 }, (_, index) => createRemarkDto({}, index + 10));
            const remark = remarkOn(NEWER, 'Абзац 30.', { text: 'Нужен источник' });
            await open(page, createRemarkListDto({ remarks: [...many, remark] }), view);
            const card = remarks.card('Нужен источник');
            await expect(remarks.marks).toHaveCount(0);

            await remarks.quoteOf(card).click();
            await expect(remarks.marks.first()).toBeInViewport();
            await expect(remarks.marks.first()).toHaveClass(/remark-mark--focused/);

            await remarks.badges.first().click();
            await expect(card).toBeInViewport();
            await expect(card).toBeFocused();
        });
    }

    test('words of both texts are quoted from the newer one', async ({ authenticatedPage: page }) => {
        const requests = await open(page);

        await writeAbout('построили', 'году', 'Проверьте год');

        const words = 'построили в 1852 году';
        expect(requests.written[0].quote).toEqual({ text: words, place: placeOf(NEWER, words) });
    });

    test('an old line that stands over the new one is quoted as it was', async ({ authenticatedPage: page }) => {
        const requests = await open(page, undefined, ONE_COLUMN);
        await diff.deletedChunks.last().scrollIntoViewIfNeeded();

        await new RemarksPage(page, diff.deletedChunks.last()).chooseWords('двадцать');
        await remarks.writeAboutWordsButton.click();
        await remarks.draftText(0).fill('Верните про восстановление');
        await remarks.publishDraft(0);
        await expect(remarks.card('Верните')).toBeVisible();

        expect(requests.written[0].quote).toEqual({ text: 'двадцать', place: placeOf(OLDER, 'двадцать') });
        await expect(diff.marksInDeletedChunks).toHaveText('двадцать');
    });

    test('a remark on the older version is marked on what is left of its words too', async ({
        authenticatedPage: page,
    }) => {
        await open(
            page,
            createRemarkListDto({ remarks: [remarkOn(OLDER, 'в 1850 году', { versionId: OLDER })] }),
            ONE_COLUMN,
        );

        await expect(remarks.marks).toHaveText(['в 185', '0', ' году']);
        await expect(remarks.badges).toHaveCount(1);
    });

    test('a selection runs through a word that carries a mark already', async ({ authenticatedPage: page }) => {
        await open(page, createRemarkListDto({ remarks: [remarkOn(OLDER, 'старой')] }), ONE_COLUMN);
        await expect(remarks.badges).toHaveCount(1);

        await remarks.chooseWords('году', 'реки');

        await expect(remarks.chosenWords).toHaveText('Выделено: «году у реки»');
        expect(await remarks.selection).toContain('старой');
        await expect(remarks.marks).toHaveText('старой');
    });

    test('words on a mark take the colour of the text, which the theme keeps legible there', async ({
        authenticatedPage: page,
    }) => {
        const layout = new LayoutPage(page);
        const marked = [
            remarkOn(OLDER, 'старой'),
            remarkOn(NEWER, 'памятный крест', {}, 2),
            remarkOn(OLDER, 'двадцать', {}, 3),
        ];
        await open(page, createRemarkListDto({ remarks: marked }), ONE_COLUMN);
        const colors = await layout.readColors(['--themed-text-primary', '--themed-remark-badge-text']);

        for (const show of [() => Promise.resolve(), () => diff.showSideBySide(), () => diff.showJsDiff()]) {
            await show();
            await expect(remarks.marks).toHaveCount(marked.length);
            for (const mark of await remarks.marks.all()) {
                await expect(mark).toHaveCSS('color', colors['--themed-text-primary']);
            }
            for (const badge of await remarks.badges.all()) {
                await expect(badge).toHaveCSS('color', colors['--themed-remark-badge-text']);
                await expect(badge).toHaveCSS('border-radius', '9px');
            }
        }
    });

    test('the marks of removed words outlive scrolling away and back', async ({ authenticatedPage: page }) => {
        await open(page, createRemarkListDto({ remarks: [remarkOn(OLDER, 'старой')] }), ONE_COLUMN);
        await diff.unfoldUnchanged();
        await expect(remarks.marks).toHaveText('старой');

        await diff.scrollToEnd();
        await expect(remarks.marks).not.toBeInViewport();
        await remarks.quoteOf(remarks.cards.first()).click();

        await expect(remarks.marks).toBeInViewport();
        await expect(remarks.marks).toHaveText('старой');
        await expect(remarks.badges).toHaveCount(1);
    });

    test('the list stands beside one text, and over two until the page is wide enough', async ({
        authenticatedPage: page,
    }) => {
        await open(page, undefined, ONE_COLUMN);
        expect(await remarks.isBeside(diff.cmDiff)).toBe(true);

        await diff.showSideBySide();
        expect(await remarks.isBeside(diff.cmDiff)).toBe(false);

        await page.setViewportSize(DESKTOP);
        await expect.poll(() => remarks.isBeside(diff.cmDiff)).toBe(true);
    });

    test('the list beside the texts fits under the line with the versions', async ({ authenticatedPage: page }) => {
        const remarksOfEdit = Array.from({ length: 20 }, (_, index) => createRemarkDto({}, index + 1));
        await open(page, createRemarkListDto({ remarks: remarksOfEdit }), ONE_COLUMN);

        const box = await remarks.list.boundingBox();

        expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(LAPTOP.height);
        expect(await diff.scrollsSideways()).toBe(false);
    });

    test('on a narrow screen a line at the bottom says what the remark does, and leads back', async ({
        authenticatedPage: page,
    }) => {
        await page.setViewportSize(NARROW);
        await open(
            page,
            createRemarkListDto({ remarks: [remarkOn(NEWER, 'памятный крест', { text: 'Какой?' })] }),
            ONE_COLUMN,
        );

        await remarks.quoteOf(remarks.cards.first()).click();
        await expect(remarks.marks.first()).toBeInViewport();
        await expect(remarks.jumpedTo).toHaveText('№ 1: Какой?');
        await remarks.toCardButton.click();

        await expect(remarks.cards.first()).toBeInViewport();
        expect(await diff.scrollsSideways()).toBe(false);
    });

    test('a member who may not write chooses no words', async ({ authenticatedPage: page }) => {
        await open(page, createRemarkListDto({ canAdd: false, remarks: [remarkOn(NEWER, 'построили')] }));
        await expect(remarks.badges).toHaveCount(1);

        await remarks.chooseWords('году');

        expect(await remarks.selection).toContain('году');
        await expect(remarks.chosenWords).toBeHidden();
    });

    test('a remark on removed words leads from the page of the version to the comparison', async ({
        authenticatedPage: page,
    }) => {
        await bypassSsr(page, '**/articles/**');
        await mockArticleShow(page, ARTICLE);
        await mockArticleVersion(page, NEWER, {
            ...createArticleVersionDto({ articleId: ARTICLE, versionId: NEWER, moderation: 'pending' }),
            html: `<p>${newer}</p>`,
            markup: newer,
        });
        await mockRemarks(page, createRemarkListDto({ remarks: [remarkOn(OLDER, 'старой')] }));
        await page.goto(`/articles/${ARTICLE}/version/${NEWER}`);

        await remarks.versionLinkOf(remarks.cards.first()).click();

        await expect(page).toHaveURL(`/history/articles/diff/${NEWER}/${OLDER}`);
        await expect(remarks.marks).toHaveText('старой');
    });

    test('are there for a news item too', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(`/history/news/diff/${NEWER}`);
        await remarks.waitForReady();

        await writeAbout('построили', 'построили', 'Кто?');

        expect(requests.written[0].quote?.place).toEqual(placeOf(NEWER, 'построили'));
    });

    test('ask for nothing while they are off', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(`${DIFF_URL}?remarks=off`);
        await diff.waitForReady();
        await expect(diff.changedText).toBeVisible();

        await expect(remarks.list).toHaveCount(0);
        expect(requests.read).toEqual([]);
    });
});
