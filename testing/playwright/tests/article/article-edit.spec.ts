import {
    test,
    expect,
    bypassSsr,
    mockArticleShow,
    mockArticleVersion,
    mockArticleSave,
    holdArticleSave,
    mockArticleSaveError,
    mockArticlePreview,
    mockArticlePreviewError,
    mockInworkCheck,
    mockInworkMark,
    mockInworkClear,
    mockLoginSuccess,
    mockAuthApi,
    mockEditCheck,
    mockNewestVersions,
    mockArticleVersionShow,
} from '../../fixtures';
import {
    createArticleVersionDto,
    createSaveArticleVersionResponseDto,
    mockArticleViewData,
    mockArticleEditData,
} from '../../mocks/articles';
import { apiSuccess, mockUsers } from '../../mocks';
import { ArticleEditPage } from '../../pages/article-edit.page';
import { ArticlePage } from '../../pages/article.page';
import { LayoutPage } from '../../pages/layout.page';
import { LoginPage } from '../../pages/login.page';
import { failChunkContaining } from '../../helpers/chunks';
import {
    getConfirmationDialogBack,
    getConfirmationDialogCancel,
    getConfirmationDialogConfirm,
    getConfirmationDialogContinue,
    getConfirmationDialogMessage,
    getConfirmationDialogTitle,
} from '../../helpers/confirmation-dialog';
import { getNotification } from '../../helpers/notification';
import { getReloadPrompt } from '../../helpers/reload-prompt';

const ARTICLE_ID = 42;
const VERSION_ID = 420;
const ARTICLE = mockArticleViewData.single;
const VERSION = mockArticleEditData.version;

test.describe('Article edit', () => {
    let editPage: ArticleEditPage;

    test.describe('Editor page', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            await mockInworkCheck(page);
            await mockInworkMark(page);
            await mockInworkClear(page);
            editPage = new ArticleEditPage(page);
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await editPage.waitForReady();
        });

        test('loads the editor page', async () => {
            await expect(editPage.root).toBeVisible();
            await expect(editPage.editorContainer).toBeVisible();
        });

        test('shows info notification when saving unchanged content', async ({ authenticatedPage: page }) => {
            await editPage.clickSave();
            await expect(getNotification(page, 'info')).toContainText('Нет изменений для сохранения');
        });

        test('navigates to article page after successful save', async ({ authenticatedPage: page }) => {
            await mockArticleSave(page);
            await editPage.typeInEditor('Новый текст статьи');
            await editPage.clickSave();
            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);
        });

        test('shows error notification when save fails with server error', async ({ authenticatedPage: page }) => {
            await mockArticleSaveError(page, 500);
            await editPage.typeInEditor('Новый текст');
            await editPage.clickSave();
            await expect(getNotification(page, 'error')).toBeVisible();
        });

        // Regression, #694: a word typed while the save was in flight went nowhere, its draft discarded.
        test('takes no typing while a save is on its way, and takes it again after a refusal', async ({
            authenticatedPage: page,
        }) => {
            const refuseSave = await holdArticleSave(page);
            await editPage.typeInEditor('Отправленный текст');
            await editPage.clickSave();
            await expect(editPage.saveAction).toBeDisabled();

            await editPage.tryTyping(' потерянный');
            await expect(editPage.editorContent).toHaveText('Отправленный текст');

            refuseSave(500);
            await expect(getNotification(page, 'error')).toBeVisible();
            await editPage.appendToEditor(' и ещё');
            await expect(editPage.editorContent).toHaveText('Отправленный текст и ещё');
        });

        test('shows 403 error notification when save is not authorized', async ({ authenticatedPage: page }) => {
            await mockArticleSaveError(page, 403, 'Нет прав для сохранения');
            await editPage.typeInEditor('Новый текст');
            await editPage.clickSave();
            await expect(getNotification(page, 'error')).toContainText('Нет прав для сохранения');
        });

        test('shows preview content on preview tab', async ({ authenticatedPage: page }) => {
            await mockArticlePreview(page, '<p>Превью статьи</p>');
            await editPage.clickPreviewTab();
            await expect(editPage.previewContent).toBeVisible();
        });

        test('asks before discarding fresh edits on cancel', async ({ authenticatedPage: page }) => {
            await editPage.typeInEditor('Свежая правка');
            await editPage.clickCancel();
            await expect(getConfirmationDialogTitle(page)).toContainText('Удалить черновик?');
            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
        });

        test('keeps the text typed just before the session expired as a draft', async ({ authenticatedPage: page }) => {
            await mockArticleSaveError(page, 401, 'Требуется авторизация');
            await editPage.typeInEditor('Текст перед истечением сессии');
            await editPage.clickSave();
            await expect(page).toHaveURL(/\/login\?returnUrl=/);

            const loginPage = new LoginPage(page);
            await loginPage.waitForReady();
            await mockLoginSuccess(page);
            await loginPage.login('user', 'password');

            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await expect(editPage.editorContent).toContainText('Текст перед истечением сессии');
        });

        test('shows error on preview tab when request fails', async ({ authenticatedPage: page }) => {
            await mockArticlePreviewError(page);
            await editPage.clickPreviewTab();
            await expect(editPage.previewError).toBeVisible();
        });
    });

    test.describe('Drafts', () => {
        test('offers the reload when a deploy removed the draft chunk', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            await mockInworkCheck(page);
            await mockInworkMark(page);
            await mockInworkClear(page);
            // The name of the draft database, found only in the chunk that opens it.
            await failChunkContaining(page, 'drevo-drafts', `/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await expect(getReloadPrompt(page).overlay).toBeHidden();

            await page.reload();

            await expect(getReloadPrompt(page).overlay).toBeVisible();
        });
    });

    test.describe('Inwork', () => {
        test('shows warning dialog when another user is currently editing', async ({ authenticatedPage: page }) => {
            await bypassSsr(page, `**/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            await mockInworkCheck(page, 'другой пользователь');
            await mockInworkMark(page);
            await mockInworkClear(page);
            editPage = new ArticleEditPage(page);
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            const dialogTitle = getConfirmationDialogTitle(page);
            await expect(dialogTitle).toBeVisible();
            await expect(dialogTitle).toContainText('Статья редактируется');
        });
    });

    test.describe('Outdated version', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            await mockArticleVersionShow(page, VERSION_ID, VERSION);
            await mockArticleSave(page);
            await mockInworkCheck(page);
            await mockInworkMark(page);
            await mockInworkClear(page);
            editPage = new ArticleEditPage(page);
        });

        test('warns on opening and on saving, and saves when the user insists', async ({ authenticatedPage: page }) => {
            await mockNewestVersions(page, { approved: VERSION_ID + 1 });
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);

            await expect(getConfirmationDialogMessage(page)).toContainText('устаревшую версию статьи');
            await getConfirmationDialogContinue(page).click();
            await expect(getConfirmationDialogTitle(page)).toBeHidden();

            await editPage.typeInEditor('Текст поверх новой редакции');
            await editPage.clickSave();
            await expect(getConfirmationDialogMessage(page)).toContainText('есть более новая редакция');
            await getConfirmationDialogConfirm(page).click();

            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);
        });

        test('goes back to the version when the user decides not to edit it', async ({ authenticatedPage: page }) => {
            await mockNewestVersions(page, { approved: VERSION_ID, pending: VERSION_ID + 1 });
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);

            await getConfirmationDialogBack(page).click();

            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}/version/${VERSION_ID}`);
        });

        test('warns on saving when a newer version appeared during the edit, keeping the text on refusal', async ({
            authenticatedPage: page,
        }) => {
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await editPage.waitForReady();
            await editPage.typeInEditor('Моя правка');
            await mockNewestVersions(page, { pending: VERSION_ID + 1 });

            await editPage.clickSave();
            await getConfirmationDialogCancel(page).click();

            await expect(getConfirmationDialogTitle(page)).toBeHidden();
            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await expect(editPage.editorContent).toContainText('Моя правка');
            await expect(editPage.saveAction).toBeEnabled();
        });
    });

    test.describe('Article content after save', () => {
        // Regression: after saving, the article view should show the newly saved content,
        // not the stale version from before editing.
        // Bug: the parent route's resolver doesn't re-run when navigating back from
        // version/:versionId/edit to the empty "article" tab (the :id param hasn't
        // changed), so route.data still emits the stale article.
        test('shows updated content on article page after successful save', async ({ authenticatedPage: page }) => {
            const NEW_VERSION_ID = VERSION_ID + 1;
            const OLD_CONTENT_TEXT = 'Старое содержимое статьи';
            const NEW_CONTENT_TEXT = 'Новое содержимое статьи';

            const oldArticle = createArticleVersionDto({
                articleId: ARTICLE_ID,
                versionId: VERSION_ID,
                content: `<p>${OLD_CONTENT_TEXT}</p>`,
            });

            const newArticle = createArticleVersionDto({
                articleId: ARTICLE_ID,
                versionId: NEW_VERSION_ID,
                content: `<p>${NEW_CONTENT_TEXT}</p>`,
            });

            // Dynamic mock: returns old article initially, new article after save completes
            let serveNewContent = false;
            await page.route(`**/api/articles/show/${ARTICLE_ID}`, route =>
                route.fulfill({ json: apiSuccess(serveNewContent ? newArticle : oldArticle) }),
            );

            await mockArticleVersion(page, VERSION_ID, mockArticleEditData.version);
            await mockInworkCheck(page);
            await mockInworkMark(page);
            await mockInworkClear(page);
            await mockArticleSave(
                page,
                createSaveArticleVersionResponseDto({ articleId: ARTICLE_ID, versionId: NEW_VERSION_ID }),
            );

            await bypassSsr(page, `**/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);
            await page.goto(`/articles/${ARTICLE_ID}/version/${VERSION_ID}/edit`);

            const editPageObj = new ArticleEditPage(page);
            await editPageObj.waitForReady();

            // From this point, the show endpoint will return the new content
            // so that a re-fetch (if the resolver re-runs) yields the updated article
            serveNewContent = true;

            await editPageObj.typeInEditor('Новый текст');
            await editPageObj.clickSave();

            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);

            const articlePage = new ArticlePage(page);
            await articlePage.waitForReady();

            // Fails without a fix: resolver doesn't re-run, old content is shown
            await expect(articlePage.content).toContainText(NEW_CONTENT_TEXT);
        });
    });

    test.describe('Opening the editor', () => {
        test('keeps the reader on the article and says why when the server refuses', async ({
            authenticatedPage: page,
        }) => {
            const reason = 'К сожалению, вы исчерпали свой лимит неподтвержденных редакций (3).';
            // The server renders no «Редактировать» (it knows no user), so on a phone the main
            // button swaps while hydrating; a client-only page leaves no such moment to click into.
            await bypassSsr(page, `**/articles/${ARTICLE_ID}`);
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            await mockArticleVersion(page, VERSION_ID, VERSION);
            await mockEditCheck(page, { allowed: false, reason });
            const articlePage = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await articlePage.waitForReady();

            await articlePage.editAction.click();

            await expect(getNotification(page, 'error')).toContainText(reason);
            await expect(page).toHaveURL(`/articles/${ARTICLE_ID}`);
            await expect(new ArticleEditPage(page).root).toHaveCount(0);
        });

        test('offers no editing to a reader without the right to edit', async ({ page }) => {
            const reader = {
                ...mockUsers.authenticated,
                permissions: { ...mockUsers.authenticated.permissions, canEdit: false },
            };
            await mockAuthApi(page, reader);
            await mockArticleShow(page, ARTICLE_ID, ARTICLE);
            const articlePage = new ArticlePage(page);
            await page.goto(`/articles/${ARTICLE_ID}`);
            await new LayoutPage(page).waitForAuthReady();
            await articlePage.tableOfContentsActionInAnyLayout.waitFor({ state: 'attached' });

            await expect(articlePage.editActionInAnyLayout).toHaveCount(0);
        });
    });
});
