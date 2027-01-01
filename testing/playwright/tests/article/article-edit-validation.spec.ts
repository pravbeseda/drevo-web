import {
    test,
    expect,
    bypassSsr,
    mockArticleVersion,
    mockArticleSave,
    mockInworkCheck,
    mockInworkMark,
    mockInworkClear,
    mockArticleShow,
} from '../../fixtures';
import { createArticleVersionDto, mockArticleViewData } from '../../mocks/articles';
import { ArticleEditPage } from '../../pages/article-edit.page';
import {
    getConfirmationDialogCancel,
    getConfirmationDialogConfirm,
    getConfirmationDialogTitle,
} from '../../helpers/confirmation-dialog';

const ARTICLE_ID = 42;
const VERSION_ID = 420;
const ARTICLE = mockArticleViewData.single;

function versionWith(content: string) {
    return createArticleVersionDto({
        articleId: ARTICLE_ID,
        versionId: VERSION_ID,
        title: 'Тестовая статья',
        content,
        moderation: 'pending',
    });
}

async function setupEditPage(page: import('@playwright/test').Page, content: string): Promise<ArticleEditPage> {
    await bypassSsr(page, `**/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
    await mockArticleShow(page, ARTICLE_ID, ARTICLE);
    await mockArticleVersion(page, VERSION_ID, versionWith(content));
    await mockInworkCheck(page);
    await mockInworkMark(page);
    await mockInworkClear(page);
    const editPage = new ArticleEditPage(page);
    await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
    await editPage.waitForReady();
    return editPage;
}

test.describe('Article edit — validation', () => {
    test.describe('Validation indicator', () => {
        test('shows check icon when content is valid', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Обычный текст');
            const indicator = editPage.validationIndicator;

            await expect(indicator).toBeVisible();
            await expect(indicator).toHaveClass(/validation-indicator--ok/);
        });

        test('shows warning count when content has warnings', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) ==');

            await expect(editPage.validationIndicator).not.toHaveClass(/validation-indicator--ok/);
            const warningSpan = editPage.validationWarning;
            await expect(warningSpan).toBeVisible();
            await expect(warningSpan).toContainText('1');
        });

        test('updates count for multiple warnings', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((one)) ((two)) ==');

            const warningSpan = editPage.validationWarning;
            await expect(warningSpan).toBeVisible();
            await expect(warningSpan).toContainText('2');
        });

        test('shows warning count for bracket issues', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'текст (без закрытия');

            const warningSpan = editPage.validationWarning;
            await expect(warningSpan).toBeVisible();
        });

        test('returns to ok state when content is fixed', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.typeInEditor('Чистый текст без проблем');
            await expect(indicator).toHaveClass(/validation-indicator--ok/);
        });
    });

    test.describe('Save with warnings', () => {
        test('shows confirmation dialog when saving content with warnings', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Чистый текст');
            await editPage.typeInEditor('== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.clickSave();

            const dialogTitle = getConfirmationDialogTitle(page);
            await expect(dialogTitle).toBeVisible();
            await expect(dialogTitle).toContainText('Предупреждения в тексте');
        });

        test('saves after user confirms warnings', async ({ authenticatedPage: page }) => {
            await mockArticleSave(page);
            const editPage = await setupEditPage(page, 'Чистый текст');
            await editPage.typeInEditor('== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.clickSave();

            await getConfirmationDialogConfirm(page).click();

            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);
        });

        test('does not save when user cancels warning dialog', async ({ authenticatedPage: page }) => {
            await mockArticleSave(page);
            const editPage = await setupEditPage(page, 'Чистый текст');
            await editPage.typeInEditor('== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.clickSave();

            await getConfirmationDialogCancel(page).click();

            await expect(page).toHaveURL(/\/edit/);
        });

        test('shows confirmation for bracket warnings on save', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'текст (без закрытия');
            // Type a space at the end to make content differ from version
            await editPage.appendToEditor(' ');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.clickSave();

            const dialogTitle = getConfirmationDialogTitle(page);
            await expect(dialogTitle).toBeVisible();
            await expect(dialogTitle).toContainText('Предупреждения в тексте');
        });
    });

    test.describe('Lint gutter', () => {
        test('shows lint marker in gutter for invalid content', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) ==');

            await expect(editPage.lintWarningMarkers.first()).toBeVisible();
        });

        test('does not show lint markers for valid content', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== Чистый заголовок ==');

            await expect(editPage.lintMarkers).toHaveCount(0);
        });
    });

    test.describe('Lint panel', () => {
        test('opens lint panel on indicator click', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await indicator.click();

            const lintPanel = editPage.lintPanel;
            await expect(lintPanel).toBeVisible();
        });

        test('displays problem list in lint panel', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) *bold* ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await indicator.click();

            const lintPanel = editPage.lintPanel;
            await expect(lintPanel).toBeVisible();
            await expect(lintPanel).toContainText('Ссылки запрещены в заголовках');
            await expect(lintPanel).toContainText('Жирный текст запрещён в заголовках');
        });

        test('replaces the fragment with the suggested fix', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Это cвятой отец');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await indicator.click();
            await editPage.applyLintFix('Заменить на «святой»');

            await expect(editPage.editorContent).toHaveText('Это святой отец');
            await expect(indicator).toHaveClass(/validation-indicator--ok/);
        });

        test('styles the fix as a link rather than the CodeMirror default button', async ({
            authenticatedPage: page,
        }) => {
            const editPage = await setupEditPage(page, 'Это cвятой отец');
            await editPage.validationIndicator.click();

            await expect(editPage.lintFixButton('Заменить на «святой»')).toHaveCSS(
                'background-color',
                'rgba(0, 0, 0, 0)',
            );
        });

        test('puts the fix on its own line, aligned with the message', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Это cвятой отец');
            await editPage.validationIndicator.click();

            const { below, indent } = await editPage.lintFixOffset(
                'Латинские и русские буквы в одном слове',
                'Заменить на «святой»',
            );

            expect(below).toBeGreaterThanOrEqual(0);
            expect(indent).toBeCloseTo(0, 0);
        });

        test('closes lint panel on second indicator click', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, '== ((ссылка)) ==');
            const indicator = editPage.validationIndicator;
            await expect(indicator).not.toHaveClass(/validation-indicator--ok/);

            await indicator.click();
            const lintPanel = editPage.lintPanel;
            await expect(lintPanel).toBeVisible();

            await indicator.click();
            await expect(lintPanel).toBeHidden();
        });
    });

    test.describe('Mixed-script letters', () => {
        test('outlines the stray letter and names its alphabet on hover', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Это cвятой отец');
            const letter = editPage.mixedScriptLetters;

            await expect(letter).toHaveText('c');
            await expect(letter).toHaveCSS('outline-style', 'solid');

            await letter.hover();

            await expect(editPage.mixedScriptHint).toHaveText('Латинская «c» среди кириллицы');
        });

        test('shows the hint and the lint message in one frame', async ({ authenticatedPage: page }) => {
            const editPage = await setupEditPage(page, 'Это cвятой отец');
            await expect(editPage.validationIndicator).not.toHaveClass(/validation-indicator--ok/);

            await editPage.mixedScriptLetters.hover();

            await expect(editPage.mixedScriptHint).toBeVisible();
            await expect(editPage.lintTooltip).toBeVisible();
            await expect(editPage.lintTooltip).toHaveCSS('border-top-style', 'none');
            await expect(editPage.lintTooltip).toHaveCSS('box-shadow', 'none');
        });
    });
});
