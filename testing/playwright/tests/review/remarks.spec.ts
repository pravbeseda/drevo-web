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
    mockRemarksError,
    mockReviewsList,
    turnRemarksOn,
} from '../../fixtures';
import { failChunkContaining } from '../../helpers/chunks';
import { getReloadPrompt } from '../../helpers/reload-prompt';
import { createArticleVersionDto, createRemarkDto, createRemarkListDto, mockUsers } from '../../mocks';
import { createNewsVersionDto } from '../../mocks/news';
import { ArticlePage } from '../../pages/article.page';
import { RemarksPage } from '../../pages/remarks.page';
import { RemarkListDto } from '@drevo-web/shared';
import { Page } from '@playwright/test';

const ARTICLE = 42;
const OLDER = 98;
const VERSION = 99;
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 390, height: 800 };
const SHORT = 'Слишком коротко. Напишите подробнее';

const versionUrl = (versionId: number): string => `/articles/${ARTICLE}/version/${versionId}`;

async function mockVersions(page: Page): Promise<void> {
    await bypassSsr(page, '**/articles/**');
    await mockAuthApi(page, mockUsers.reviewer);
    await mockReviewsList(page);
    await mockArticleShow(page, ARTICLE);
    for (const versionId of [OLDER, VERSION]) {
        await mockArticleVersion(
            page,
            versionId,
            createArticleVersionDto({
                articleId: ARTICLE,
                versionId,
                moderation: 'pending',
                content: '<p>Он сгорел весной 1842 года.</p>'.repeat(60),
            }),
        );
    }
}

test.describe('Remarks on an edit, turned off', () => {
    test('asks for nothing and shows nothing', async ({ authenticatedPage: page }) => {
        await mockVersions(page);
        const requests = await mockRemarks(page, createRemarkListDto({ remarks: [createRemarkDto()] }));
        const remarks = new RemarksPage(page);

        await page.goto(versionUrl(VERSION));
        await new ArticlePage(page).versionBanner.waitFor();

        await expect(remarks.list).toHaveCount(0);
        expect(requests.read).toEqual([]);
    });

    test('is turned on and off by the address, which is cleaned of it', async ({ authenticatedPage: page }) => {
        await mockVersions(page);
        await mockRemarks(page, createRemarkListDto());
        const remarks = new RemarksPage(page);

        await page.goto(`${versionUrl(VERSION)}?remarks=on`);
        await remarks.waitForReady();
        await expect(page).toHaveURL(versionUrl(VERSION));
        await page.reload();
        await remarks.waitForReady();

        await page.goto(`${versionUrl(VERSION)}?remarks=off`);
        await new ArticlePage(page).versionBanner.waitFor();
        await expect(page).toHaveURL(versionUrl(VERSION));
        await expect(remarks.list).toHaveCount(0);
    });
});

test.describe('Remarks on an edit', () => {
    let remarks: RemarksPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        await mockVersions(page);
        await turnRemarksOn(page);
        remarks = new RemarksPage(page);
    });

    test('a reviewer publishes one remark, then all, and deletes one', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(versionUrl(VERSION));
        await expect(remarks.count).toHaveText('Замечаний пока нет');

        await remarks.writeDraft('Нужен источник');
        await remarks.writeDraft('Проверьте год');
        await remarks.writeDraft('Добавьте ссылку');
        await expect(remarks.draftsBlock).toContainText('Черновики: 3. Их видите только вы');

        await remarks.publishDraft(0);
        await expect(remarks.card('Нужен источник')).toBeVisible();
        await expect(remarks.drafts).toHaveCount(2);

        await remarks.publishAllButton.click();
        await expect(remarks.count).toHaveText('Замечаний: 3');
        await expect(remarks.drafts).toHaveCount(0);
        expect(requests.written.map(remark => remark.text)).toEqual([
            'Нужен источник',
            'Проверьте год',
            'Добавьте ссылку',
        ]);

        await remarks.deleteRemark('Проверьте год');
        await expect(remarks.count).toHaveText('Замечаний: 2');
        await expect(remarks.card('Проверьте год')).toHaveCount(0);
    });

    test('another member reads them on every version of the edit', async ({ authenticatedPage: page }) => {
        await mockAuthApi(page, mockUsers.authenticated);
        const requests = await mockRemarks(
            page,
            createRemarkListDto({ canAdd: false, remarks: [createRemarkDto({ text: 'Нужен источник' })] }),
        );

        for (const versionId of [OLDER, VERSION]) {
            await page.goto(versionUrl(versionId));
            await expect(remarks.card('Нужен источник')).toBeVisible();
            await expect(remarks.addButton).toHaveCount(0);
        }

        expect(requests.read).toEqual([OLDER, VERSION]);
    });

    test('drafts outlive a reload and are offered on a newer version', async ({ authenticatedPage: page }) => {
        const requests = await mockRemarks(page, createRemarkListDto());
        await page.goto(versionUrl(OLDER));
        await remarks.writeDraft('Нужен источник');
        await remarks.writeDraft('Проверьте год');

        await page.reload();
        await expect(remarks.draftText(0)).toHaveValue('Нужен источник');
        await expect(remarks.draftText(1)).toHaveValue('Проверьте год');

        await page.goto(versionUrl(VERSION));
        await expect(remarks.draftText(1)).toHaveValue('Проверьте год');
        await remarks.publishDraft(1);
        await expect(remarks.card('Проверьте год')).toBeVisible();
        expect(requests.written).toEqual([{ text: 'Проверьте год', versionId: OLDER }]);

        await page.reload();
        await expect(remarks.draftText(0)).toHaveValue('Нужен источник');
        await expect(remarks.drafts).toHaveCount(1);
    });

    test('a refused draft stays with the reason, and the rest are published', async ({ authenticatedPage: page }) => {
        await mockRemarks(page, createRemarkListDto(), { 'Источник?': SHORT });
        await page.goto(versionUrl(VERSION));
        await remarks.writeDraft('Источник?');
        await remarks.writeDraft('Проверьте год');

        await remarks.publishAllButton.click();

        await expect(remarks.card('Проверьте год')).toBeVisible();
        await expect(remarks.drafts).toHaveCount(1);
        await expect(remarks.draftRefusal(0)).toHaveText(SHORT);
        await expect(remarks.draftText(0)).toHaveValue('Источник?');
    });

    test('a list that did not load leaves the page standing and is asked for again', async ({
        authenticatedPage: page,
    }) => {
        await mockRemarksError(page);
        await page.goto(versionUrl(VERSION));
        await expect(remarks.error).toHaveText('Не удалось загрузить замечания');
        await expect(new ArticlePage(page).versionBanner).toBeVisible();

        await mockRemarks(page, createRemarkListDto({ remarks: [createRemarkDto()] }));
        await remarks.retryButton.click();

        await expect(remarks.count).toHaveText('Замечаний: 1');
    });

    test('offers the reload when a deploy removed the code of the remarks', async ({ authenticatedPage: page }) => {
        await mockRemarks(page, createRemarkListDto());
        await failChunkContaining(page, 'remark-drafts-publish', versionUrl(VERSION));

        await page.reload();

        await expect(getReloadPrompt(page).overlay).toBeVisible();
    });

    test('stands on a news item too', async ({ authenticatedPage: page }) => {
        const news = createNewsVersionDto({ versionId: VERSION, moderation: 'pending' });
        await mockNewsShow(page, 1, news);
        await mockNewsVersion(page, VERSION, news);
        await mockRemarks(page, createRemarkListDto({ remarks: [createRemarkDto({ text: 'Нужен источник' })] }));

        await page.goto(`/news/1/version/${VERSION}`);

        await expect(remarks.card('Нужен источник')).toBeVisible();
    });

    test.describe('layout', () => {
        const LONG: RemarkListDto = createRemarkListDto({
            remarks: Array.from({ length: 30 }, (_, index) => createRemarkDto({}, index + 1)),
        });

        test('sticks beside the text and scrolls by itself', async ({ authenticatedPage: page }) => {
            await page.setViewportSize(WIDE);
            await mockRemarks(page, LONG);
            await page.goto(versionUrl(VERSION));
            const banner = new ArticlePage(page).versionBanner;
            await remarks.waitForReady();
            expect(await remarks.isBeside(banner)).toBe(true);

            await remarks.scrollPageToEnd();

            await expect(remarks.count).toBeInViewport();
            await expect(banner).not.toBeInViewport();
            await remarks.cards.last().scrollIntoViewIfNeeded();
            await expect(remarks.cards.last()).toBeInViewport();
        });

        test('stands over the text where two columns do not fit', async ({ authenticatedPage: page }) => {
            await page.setViewportSize(NARROW);
            await mockRemarks(page, createRemarkListDto());
            await page.goto(versionUrl(VERSION));
            await remarks.waitForReady();

            expect(await remarks.isBeside(new ArticlePage(page).versionBanner)).toBe(false);
        });
    });
});
