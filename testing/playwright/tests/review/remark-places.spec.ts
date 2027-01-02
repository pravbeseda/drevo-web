import {
    test,
    expect,
    bypassSsr,
    mockArticleShow,
    mockArticleVersion,
    mockAuthApi,
    mockNewsShow,
    mockNewsVersion,
    mockRemarks,
    mockReviewsList,
    turnRemarksOn,
} from '../../fixtures';
import { createArticleVersionDto, createRemarkDto, createRemarkListDto, mockUsers, remarkedText } from '../../mocks';
import { createNewsVersionDto } from '../../mocks/news';
import { RemarksPage } from '../../pages/remarks.page';
import { RemarkDto } from '@drevo-web/shared';

const ARTICLE = 42;
const OLDER = 98;
const VERSION = 99;
const VERSION_URL = `/articles/${ARTICLE}/version/${VERSION}`;
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 390, height: 800 };
const { markup, html } = remarkedText;

/** A remark about words of the text, as they stand in its markup. */
function remarkOn(words: string, inMarkup = words, overrides: Partial<RemarkDto> = {}, index = 1): RemarkDto {
    const from = markup.indexOf(inMarkup);
    return createRemarkDto(
        { quote: { text: words, place: { versionId: VERSION, from, to: from + inMarkup.length } }, ...overrides },
        index,
    );
}

test.describe('Remarks on words of the text', () => {
    let remarks: RemarksPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await bypassSsr(page, '**/articles/**');
        await mockAuthApi(page, mockUsers.reviewer);
        await mockReviewsList(page);
        await mockArticleShow(page, ARTICLE);
        for (const versionId of [OLDER, VERSION]) {
            await mockArticleVersion(page, versionId, {
                ...createArticleVersionDto({ articleId: ARTICLE, versionId, moderation: 'pending' }),
                html,
                markup,
            });
        }
        await turnRemarksOn(page);
        await page.setViewportSize(WIDE);
        remarks = new RemarksPage(page);
    });

    test('a reviewer chooses words, writes about them and sees them marked', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(VERSION_URL);
        await remarks.waitForReady();

        await remarks.chooseWords('сгорел', '1842');
        await expect(remarks.chosenWords).toHaveText('Выделено: «сгорел весной[1] 1842»');
        await remarks.writeAboutWordsButton.click();
        await expect(remarks.chosenWords).toBeHidden();
        await expect(remarks.draftText(0)).toBeFocused();
        await expect(remarks.badges.first()).toHaveAttribute('data-label', 'черновик');

        await remarks.draftText(0).fill('Нужен источник');
        await remarks.publishDraft(0);

        await expect(remarks.card('Нужен источник')).toContainText('сгорел весной[1] 1842');
        await expect(remarks.badges).toHaveCount(1);
        await expect(remarks.badges).toHaveAttribute('data-label', '1');
        const inMarkup = 'сгорел весной[[Летопись прихода, с. 14]] 1842';
        const from = markup.indexOf(inMarkup);
        expect(requests.written).toEqual([
            {
                text: 'Нужен источник',
                versionId: VERSION,
                quote: {
                    text: 'сгорел весной[1] 1842',
                    place: { versionId: VERSION, from, to: from + inMarkup.length },
                },
            },
        ]);
    });

    for (const [what, first, last, inMarkup, words] of [
        [
            'bold and a link',
            'Троицкий',
            'Дубровке',
            'Троицкий храм* в селе ((Дубровка=Дубровке',
            'Троицкий храм в селе Дубровке',
        ],
        ['a heading and the text under it', 'История', 'Первый', 'История ==\n\nПервый', 'История Первый'],
        ['a footnote', 'Летопись', 'с. 14', 'Летопись прихода, с. 14', 'Летопись прихода, с. 14'],
    ] as const) {
        test(`words come out as chosen with ${what}`, async ({ authenticatedPage: page }) => {
            const requests = await mockRemarks(page, createRemarkListDto());
            await page.goto(VERSION_URL);
            await remarks.waitForReady();
            await remarks.bringTextUp(first);

            await remarks.chooseWords(first, last);
            await remarks.writeAboutWordsButton.click();
            await remarks.draftText(0).fill('Проверьте');
            await remarks.publishDraft(0);
            await expect(remarks.card('Проверьте')).toBeVisible();

            const place = requests.written[0].quote?.place;
            expect(markup.slice(place?.from, place?.to)).toBe(inMarkup);
            expect(requests.written[0].quote?.text).toBe(words);
        });
    }

    test('words that are folded away are not in the quote', async ({ authenticatedPage: page }) => {
        const folded = {
            markup: 'Он сгорел весной.\n\nЗачало 5.\n\nЕго отстроили.',
            html: '<p>Он сгорел весной.</p><div class="cmnt" style="display: none">Зачало 5.</div><p>Его отстроили.</p>',
        };
        await mockArticleVersion(page, VERSION, {
            ...createArticleVersionDto({ articleId: ARTICLE, versionId: VERSION, moderation: 'pending' }),
            ...folded,
        });
        await mockRemarks(page, createRemarkListDto());
        await page.goto(VERSION_URL);
        await remarks.waitForReady();

        await remarks.chooseWords('весной', 'Его');

        await expect(remarks.chosenWords).toHaveText('Выделено: «весной. Его»');
    });

    test('words without a place stay in the remark, which is said beforehand', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(VERSION_URL);
        await remarks.waitForReady();

        await remarks.chooseWords('Вид с запада');
        await remarks.writeAboutWordsButton.click();
        await expect(remarks.draftNote(0)).toHaveText('Отметить место не получится, но слова останутся в замечании');
        await remarks.draftText(0).fill('Это вид с юга');
        await remarks.publishDraft(0);

        await expect(remarks.card('Это вид с юга')).toContainText('Вид с запада');
        await expect(remarks.marks).toHaveCount(0);
        expect(requests.written[0].quote).toEqual({ text: 'Вид с запада' });
    });

    test('a card leads to the words, and a badge back to the card', async ({ authenticatedPage: page }) => {
        const many = Array.from({ length: 12 }, (_, index) => createRemarkDto({}, index + 10));
        await mockRemarks(
            page,
            createRemarkListDto({ remarks: [...many, remarkOn('Освятили его', undefined, { text: 'Кто освятил?' })] }),
        );
        await page.goto(VERSION_URL);
        const card = remarks.card('Кто освятил?');
        await expect(remarks.marks).not.toBeInViewport();

        await remarks.quoteOf(card).click();
        await expect(remarks.marks).toBeInViewport();
        await expect(remarks.marks).toHaveClass(/remark-mark--focused/);
        await expect(remarks.jumpedTo).toBeHidden();

        await remarks.scrollListToStart();
        await expect(card).not.toBeInViewport();
        await remarks.badges.click();
        await expect(card).toBeInViewport();
        await expect(card).toBeFocused();
    });

    test('the cards stand in the order of the text, those on the whole edit first', async ({
        authenticatedPage: page,
    }) => {
        await mockRemarks(
            page,
            createRemarkListDto({
                remarks: [
                    remarkOn('Освятили его', undefined, {}, 1),
                    remarkOn('Троицкий храм', undefined, {}, 2),
                    createRemarkDto({}, 3),
                ],
            }),
        );

        await page.goto(VERSION_URL);

        await expect(remarks.cards).toContainText(['№ 3', '№ 2', '№ 1']);
    });

    test('a link among marked words goes on working', async ({ authenticatedPage: page }) => {
        await mockRemarks(
            page,
            createRemarkListDto({ remarks: [remarkOn('в селе Дубровке', 'в селе ((Дубровка=Дубровке')] }),
        );
        await page.goto(VERSION_URL);

        await remarks.marks.filter({ hasText: 'Дубровке' }).click();

        await expect(page).toHaveURL(/\/articles\/find\//);
    });

    test('a remark written to another version keeps its words and leads there', async ({ authenticatedPage: page }) => {
        const from = markup.indexOf('Троицкий');
        const place = { versionId: OLDER, from, to: from + 'Троицкий'.length };
        await mockRemarks(
            page,
            createRemarkListDto({
                remarks: [createRemarkDto({ versionId: OLDER, quote: { text: 'стояла церковь', place } })],
            }),
        );
        await page.goto(VERSION_URL);
        const card = remarks.cards.first();
        await expect(card).toContainText('стояла церковь');
        await expect(remarks.marks).toHaveCount(0);

        await remarks.versionLinkOf(card).click();

        await expect(page).toHaveURL(`/articles/${ARTICLE}/version/${OLDER}`);
        await expect(remarks.marks.first()).toBeAttached();
    });

    test('on a narrow screen a line at the bottom says what the remark does, and leads back', async ({
        authenticatedPage: page,
    }) => {
        await page.setViewportSize(NARROW);
        await mockRemarks(
            page,
            createRemarkListDto({ remarks: [remarkOn('Освятили его', undefined, { text: 'Кто освятил?' })] }),
        );
        await page.goto(VERSION_URL);

        await remarks.quoteOf(remarks.cards.first()).click();
        await expect(remarks.marks).toBeInViewport();
        await expect(remarks.jumpedTo).toHaveText('№ 1: Кто освятил?');
        await expect(remarks.jumpedTo).toBeInViewport();

        await remarks.toCardButton.click();
        await expect(remarks.cards.first()).toBeInViewport();
        await expect(remarks.jumpedTo).toBeHidden();
    });

    test('a member who may not write chooses no words', async ({ authenticatedPage: page }) => {
        await mockRemarks(page, createRemarkListDto({ canAdd: false, remarks: [remarkOn('Троицкий храм')] }));
        await page.goto(VERSION_URL);
        await expect(remarks.badges).toHaveCount(1);

        await remarks.chooseWords('сгорел', '1842');

        expect(await remarks.selection).toContain('сгорел');
        await expect(remarks.chosenWords).toBeHidden();
    });

    test('are chosen and marked on a news item too', async ({ authenticatedPage: page }) => {
        const news = { ...createNewsVersionDto({ versionId: VERSION, moderation: 'pending' }), html, markup };
        await mockNewsShow(page, 1, news);
        await mockNewsVersion(page, VERSION, news);
        await mockRemarks(page, createRemarkListDto());
        await page.goto(`/news/1/version/${VERSION}`);
        await remarks.waitForReady();

        await remarks.chooseWords('сгорел весной');
        await remarks.writeAboutWordsButton.click();

        await expect(remarks.marks).toHaveText('сгорел весной');
    });

    test('leave the list and the marks out of print', async ({ authenticatedPage: page }) => {
        await mockRemarks(page, createRemarkListDto({ remarks: [remarkOn('Троицкий храм')] }));
        await page.goto(VERSION_URL);
        await expect(remarks.badges).toBeVisible();

        await page.emulateMedia({ media: 'print' });

        await expect(remarks.list).toBeHidden();
        await expect(remarks.badges).toBeHidden();
        await expect(remarks.marks).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });
});
