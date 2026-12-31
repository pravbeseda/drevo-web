import { ArticleService } from '../../../services/articles';
import { InworkService } from '../../../services/inwork';
import { AuthService } from '../../../services/auth/auth.service';
import { NewsService } from '../../../services/news/news.service';
import { LinksService } from '../../../services/links/links.service';
import { PageEditSession, toEditSession } from '../../models/page-edit-session';
import { DraftEditorService } from '../../services/draft-editor/draft-editor.service';
import { createMockArticle } from '../../testing/article-testing.helper';
import { createMockUser, expectObjectLike } from '@drevo-web/shared/testing';
import { PageEditComponent } from './page-edit.component';
import { NewsFieldsComponent } from '../news-fields/news-fields.component';
import { NewsTopicSidebarActionComponent } from '../news-topic-sidebar-action/news-topic-sidebar-action.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { SaveArticleVersionResult } from '@drevo-web/shared';
import { ConfirmationConfig, ConfirmationService } from '@drevo-web/ui/confirmation';
import { LoggerService, NotificationService } from '@drevo-web/core';
import { createComponentFactory, Spectator, SpyObject } from '@ngneat/spectator/jest';
import { firstValueFrom, NEVER, of, Subject, throwError } from 'rxjs';

const DRAFT_ROUTE = '/articles/123/version/456/edit';

const mockDraftEditorService = {
    getDraft: jest.fn().mockResolvedValue(undefined),
    onContentChanged: jest.fn(),
    discardDraft: jest.fn().mockResolvedValue(undefined),
    flush: jest.fn(),
    hasActiveSession: jest.fn().mockReturnValue(false),
};
const mockDraftEditorServiceProvider = { provide: DraftEditorService, useValue: mockDraftEditorService };

const mockLinks = { getLinkStatuses: jest.fn() };
const mockLinksServiceProvider = { provide: LinksService, useValue: mockLinks };

const mockInwork = {
    getActiveEditor: jest.fn().mockReturnValue(of(undefined)),
    markEditing: jest.fn().mockReturnValue(of(undefined)),
    clearEditing: jest.fn().mockReturnValue(of(undefined)),
};
const mockInworkServiceProvider = { provide: InworkService, useValue: mockInwork };

const readerAuth = { provide: AuthService, useValue: { user$: of(createMockUser()) } };
const moderatorAuth = {
    provide: AuthService,
    useValue: { user$: of(createMockUser({ role: 'moder', permissions: { canModerate: true } })) },
};

const mockVersion = createMockArticle({
    title: 'Test Article Title',
    content: '<p>Test article content</p>',
});

function createMockActivatedRoute(session: PageEditSession = toEditSession(mockVersion, 'articles')) {
    return {
        provide: ActivatedRoute,
        useValue: {
            snapshot: {
                data: { session },
            },
        },
    };
}

describe('PageEditComponent', () => {
    let spectator: Spectator<PageEditComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let notificationService: SpyObject<NotificationService>;
    let router: jest.Mocked<Router>;
    let confirmationService: jest.Mocked<ConfirmationService>;
    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [mockLoggerProvider(), createMockActivatedRoute(), readerAuth],
        detectChanges: false,
    });

    beforeEach(() => {
        mockDraftEditorService.getDraft.mockResolvedValue(undefined);
        mockDraftEditorService.hasActiveSession.mockReturnValue(false);
        mockDraftEditorService.onContentChanged.mockClear();
        mockDraftEditorService.discardDraft.mockClear();
        mockDraftEditorService.flush.mockClear();
        mockInwork.getActiveEditor.mockClear().mockReturnValue(of(undefined));
        mockInwork.markEditing.mockClear().mockReturnValue(of(undefined));
        mockInwork.clearEditing.mockClear().mockReturnValue(of(undefined));
        spectator = createComponent();
        articleService = spectator.inject(ArticleService);
        articleService.hasNewerVersion.mockReturnValue(of(false));
        notificationService = spectator.inject(NotificationService);
        router = spectator.inject(Router);
        router.navigateByUrl.mockResolvedValue(true);
        confirmationService = spectator.inject(ConfirmationService);
    });

    it('should create', () => {
        spectator.detectChanges();
        expect(spectator.component).toBeTruthy();
    });

    describe('version from route data', () => {
        it('should read version from route data', () => {
            spectator.detectChanges();

            expect(spectator.component.editorContent()).toBe('<p>Test article content</p>');
        });

        it('should render editor component with version content', () => {
            spectator.detectChanges();

            const editorComponent = spectator.query('lib-editor');
            expect(editorComponent).toBeTruthy();
        });

        it('should call getDraft after initialization', () => {
            spectator.detectChanges();

            expect(mockDraftEditorService.getDraft).toHaveBeenCalledWith(DRAFT_ROUTE);
        });

        it('should keep original content when no draft exists', async () => {
            spectator.detectChanges();
            await mockDraftEditorService.getDraft.mock.results[0].value;

            expect(spectator.component.editorContent()).toBe('<p>Test article content</p>');
        });

        it('should show restore dialog when draft exists on first entry', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('restore'));

            spectator = createComponent();
            confirmationService = spectator.inject(ConfirmationService);
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;

            expect(confirmationService.open).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: 'Найден черновик',
                    disableClose: true,
                }),
            );
        });

        it('should restore draft content when user confirms restore', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('restore'));

            spectator = createComponent();
            confirmationService = spectator.inject(ConfirmationService);
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;
            // Wait for showRestoreDraftDialog to complete
            await Promise.resolve();

            expect(spectator.component.editorContent()).toBe('draft content');
        });

        it('should delete the draft when the reader chooses to', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('discard'));

            spectator = createComponent();
            confirmationService = spectator.inject(ConfirmationService);
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;
            await Promise.resolve();

            expect(mockDraftEditorService.discardDraft).toHaveBeenCalledWith(DRAFT_ROUTE);
        });

        it('should keep the draft when a navigation closes the dialog before the reader answers', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of(undefined));

            spectator = createComponent();
            confirmationService = spectator.inject(ConfirmationService);
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;
            await Promise.resolve();

            expect(mockDraftEditorService.discardDraft).not.toHaveBeenCalled();
            expect(spectator.component.editorContent()).toBe('<p>Test article content</p>');
        });

        it('should silently restore draft on re-entry', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            mockDraftEditorService.hasActiveSession.mockReturnValue(true);

            spectator = createComponent();
            confirmationService = spectator.inject(ConfirmationService);
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;

            expect(spectator.component.editorContent()).toBe('draft content');
            expect(confirmationService.open).not.toHaveBeenCalled();
        });

        it('should save restored draft content without extra contentChanged event', async () => {
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'draft content', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('restore'));

            spectator = createComponent();
            articleService = spectator.inject(ArticleService);
            articleService.hasNewerVersion.mockReturnValue(of(false));
            confirmationService = spectator.inject(ConfirmationService);
            articleService.saveArticleVersion.mockReturnValue(
                of({
                    articleId: 123,
                    versionId: 999,
                    title: 'Test Article Title',
                    author: 'Test Author',
                    date: new Date('2024-01-15T10:00:00Z'),
                    approved: 0,
                }),
            );
            spectator.detectChanges();

            await mockDraftEditorService.getDraft.mock.results[0].value;
            await Promise.resolve();

            spectator.component.save();

            expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
                {
                    versionId: 456,
                    content: 'draft content',
                },
                'articles',
            );
        });
    });

    describe('ngOnDestroy', () => {
        it('should call flush on destroy', () => {
            spectator.detectChanges();
            spectator.component.ngOnDestroy();

            expect(mockDraftEditorService.flush).toHaveBeenCalled();
        });
    });

    describe('updateLinks method', () => {
        it('should have empty initial updateLinksState', () => {
            spectator.detectChanges();

            expect(spectator.component.updateLinksState()).toEqual({});
        });

        it('should call linksService.getLinkStatuses with given links', () => {
            mockLinks.getLinkStatuses.mockReturnValue(of({}));
            spectator.detectChanges();

            spectator.component.updateLinks(['link1', 'link2']);

            expect(mockLinks.getLinkStatuses).toHaveBeenCalledWith(['link1', 'link2']);
        });

        it('should update updateLinksState with link statuses', () => {
            const mockStatuses = { link1: true, link2: false };
            mockLinks.getLinkStatuses.mockReturnValue(of(mockStatuses));
            spectator.detectChanges();

            spectator.component.updateLinks(['link1', 'link2']);

            expect(spectator.component.updateLinksState()).toEqual(mockStatuses);
        });

        it('should not throw on error from linksService', () => {
            mockLinks.getLinkStatuses.mockReturnValue(throwError(() => new Error('Network error')));
            spectator.detectChanges();

            expect(() => {
                spectator.component.updateLinks(['link1']);
            }).not.toThrow();
        });
    });

    describe('contentChanged method', () => {
        it('should accept content string without throwing', () => {
            spectator.detectChanges();

            expect(() => {
                spectator.component.contentChanged('new content');
            }).not.toThrow();
        });

        it('should call draftEditor.onContentChanged with correct input', () => {
            spectator.detectChanges();

            spectator.component.contentChanged('updated content');

            expect(mockDraftEditorService.onContentChanged).toHaveBeenCalledWith({
                route: DRAFT_ROUTE,
                title: 'Test Article Title',
                text: 'updated content',
            });
        });
    });

    describe('save method', () => {
        const mockSaveResult: SaveArticleVersionResult = {
            articleId: 123,
            versionId: 999,
            title: 'Test Article Title',
            author: 'Test Author',
            date: new Date('2024-01-15T10:00:00Z'),
            approved: 0,
        };

        beforeEach(() => {
            articleService.saveArticleVersion.mockReturnValue(of(mockSaveResult));
        });

        it('should not save when already saving', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            articleService.saveArticleVersion.mockReturnValue(NEVER);
            spectator.component.save();
            spectator.component.save();

            expect(articleService.saveArticleVersion).toHaveBeenCalledTimes(1);
        });

        it('should show info notification when content has not changed', () => {
            spectator.detectChanges();

            spectator.component.save();

            expect(notificationService.info).toHaveBeenCalledWith('Нет изменений для сохранения');
            expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
        });

        it('should save when content has changed', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
                {
                    versionId: 456,
                    content: 'new content',
                },
                'articles',
            );
        });

        it('should set isSaving to true while saving', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');
            articleService.saveArticleVersion.mockReturnValue(NEVER);

            spectator.component.save();

            expect(spectator.component.isSaving()).toBe(true);
        });

        it('should navigate to article page on successful save', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123');
        });

        it('should show success notification on successful save', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            expect(notificationService.success).toHaveBeenCalledWith('Статья сохранена');
        });

        it('should discard draft after successful save', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            expect(mockDraftEditorService.discardDraft).toHaveBeenCalledWith(DRAFT_ROUTE);
        });

        it('should set isSaving to false once the page is left after a successful save', async () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            await spectator.fixture.whenStable();
            expect(spectator.component.isSaving()).toBe(false);
        });

        it('should show error notification on 401 error', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(notificationService.error).toHaveBeenCalledWith('Необходима авторизация');
        });

        it('should show error notification on 403 error', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({ status: 403, statusText: 'Forbidden' });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(notificationService.error).toHaveBeenCalledWith('Нет прав для сохранения');
        });

        it('should show custom error message from 403 response', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({
                status: 403,
                statusText: 'Forbidden',
                error: { error: 'Статья заблокирована' },
            });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(notificationService.error).toHaveBeenCalledWith('Статья заблокирована');
        });

        it('should show generic error message on other errors', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error' });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(notificationService.error).toHaveBeenCalledWith('Ошибка сохранения');
        });

        it('should show error message from response body', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({
                status: 500,
                statusText: 'Server Error',
                error: { error: 'Внутренняя ошибка сервера' },
            });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(notificationService.error).toHaveBeenCalledWith('Внутренняя ошибка сервера');
        });

        it('should not treat a 409 DUPLICATE_TITLE as a duplicate on a version save', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({
                status: 409,
                statusText: 'Conflict',
                error: { error: 'Конфликт', errorCode: 'DUPLICATE_TITLE', data: { articleId: 321 } },
            });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            // Version save has no title to duplicate — must not bounce the editor.
            expect(router.navigate).not.toHaveBeenCalled();
            expect(router.navigateByUrl).not.toHaveBeenCalled();
            expect(notificationService.error).toHaveBeenCalledWith('Конфликт');
        });

        it('should set isSaving to false after error', () => {
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error' });
            articleService.saveArticleVersion.mockReturnValue(throwError(() => error));

            spectator.component.save();

            expect(spectator.component.isSaving()).toBe(false);
        });

        describe('validation', () => {
            it('should show confirmation when content has warnings', () => {
                confirmationService.open.mockReturnValue(NEVER);
                spectator.detectChanges();
                spectator.component.contentChanged('== ((ссылка)) ==');

                spectator.component.save();

                expect(confirmationService.open).toHaveBeenCalledWith(
                    expect.objectContaining({
                        title: 'Предупреждения в тексте',
                    }),
                );
                expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
            });

            it('should save after user confirms warnings', () => {
                confirmationService.open.mockReturnValue(of('confirm'));
                spectator.detectChanges();
                spectator.component.contentChanged('== ((ссылка)) ==');

                spectator.component.save();

                expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
                    {
                        versionId: 456,
                        content: '== ((ссылка)) ==',
                    },
                    'articles',
                );
            });

            it('should not save when user cancels warning dialog', () => {
                confirmationService.open.mockReturnValue(of('cancel'));
                spectator.detectChanges();
                spectator.component.contentChanged('== ((ссылка)) ==');

                spectator.component.save();

                expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
            });

            it('should show confirmation for bracket warnings', () => {
                confirmationService.open.mockReturnValue(NEVER);
                spectator.detectChanges();
                spectator.component.contentChanged('текст (без закрытия');

                spectator.component.save();

                expect(confirmationService.open).toHaveBeenCalledWith(
                    expect.objectContaining({
                        title: 'Предупреждения в тексте',
                    }),
                );
                expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
            });
        });
    });

    describe('validation indicators', () => {
        it('should default to no problems', () => {
            spectator.detectChanges();

            expect(spectator.component.validationResult()).toEqual({ errors: 0, warnings: 0 });
            expect(spectator.component.hasProblems()).toBe(false);
        });

        it('should update on validationChange', () => {
            spectator.detectChanges();

            spectator.component.onValidationChange({ errors: 2, warnings: 1 });

            expect(spectator.component.validationResult()).toEqual({ errors: 2, warnings: 1 });
        });

        it('should compute hasErrors', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 1, warnings: 0 });

            expect(spectator.component.hasErrors()).toBe(true);
            expect(spectator.component.hasWarnings()).toBe(false);
        });

        it('should compute hasWarnings', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 0, warnings: 3 });

            expect(spectator.component.hasErrors()).toBe(false);
            expect(spectator.component.hasWarnings()).toBe(true);
        });

        it('should compute hasProblems when both exist', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 1, warnings: 2 });

            expect(spectator.component.hasProblems()).toBe(true);
        });

        it('should return "Проблем нет" tooltip when no problems', () => {
            spectator.detectChanges();

            expect(spectator.component.validationTooltip()).toBe('Проблем нет');
        });

        it('should return errors-only tooltip', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 3, warnings: 0 });

            expect(spectator.component.validationTooltip()).toBe('Ошибок: 3');
        });

        it('should return warnings-only tooltip', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 0, warnings: 2 });

            expect(spectator.component.validationTooltip()).toBe('Предупреждений: 2');
        });

        it('should return combined tooltip', () => {
            spectator.detectChanges();
            spectator.component.onValidationChange({ errors: 1, warnings: 2 });

            expect(spectator.component.validationTooltip()).toBe('Ошибок: 1. Предупреждений: 2');
        });
    });

    describe('onTabChange method', () => {
        it('should call requestMeasure via requestAnimationFrame when switching to editor tab', () => {
            spectator.detectChanges();
            const rafSpy = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(cb => {
                cb(0);
                return 0;
            });
            const measureSpy = jest.fn();

            // Set up a mock editorComponent with requestMeasure
            Object.defineProperty(spectator.component, 'editorComponent', {
                get: () => ({ requestMeasure: measureSpy }),
                configurable: true,
            });

            spectator.component.onTabChange(0);

            expect(rafSpy).toHaveBeenCalled();
            expect(measureSpy).toHaveBeenCalled();
            rafSpy.mockRestore();
        });

        it('should not call requestAnimationFrame when switching to non-editor tab', () => {
            spectator.detectChanges();
            const rafSpy = jest.spyOn(globalThis, 'requestAnimationFrame');

            spectator.component.onTabChange(1);

            expect(rafSpy).not.toHaveBeenCalled();
            rafSpy.mockRestore();
        });
    });

    describe('inwork integration', () => {
        it('should check inwork status on init', () => {
            spectator.detectChanges();

            expect(mockInwork.getActiveEditor).toHaveBeenCalledWith('Test Article Title');
        });

        it('should mark editing when no other editor found', () => {
            mockInwork.getActiveEditor.mockReturnValue(of(undefined));
            spectator.detectChanges();

            expect(mockInwork.markEditing).toHaveBeenCalledWith('Test Article Title', 456);
        });

        it('should show warning dialog when another editor is found', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            confirmationService.open.mockReturnValue(NEVER);
            spectator.detectChanges();

            expect(confirmationService.open).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: 'Статья редактируется',
                    disableClose: true,
                }),
            );
            expect(mockInwork.markEditing).not.toHaveBeenCalled();
        });

        it('should mark editing when user chooses to continue despite warning', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            confirmationService.open.mockReturnValue(of('continue'));
            spectator.detectChanges();

            expect(mockInwork.markEditing).toHaveBeenCalledWith('Test Article Title', 456);
        });

        it('should navigate back when user chooses not to edit', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            confirmationService.open.mockReturnValue(of('back'));
            spectator.detectChanges();

            expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123');
            expect(mockInwork.markEditing).not.toHaveBeenCalled();
        });

        it('should leave the reader to the navigation that closed the warning before they answered', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            confirmationService.open.mockReturnValue(of(undefined));
            spectator.detectChanges();

            expect(router.navigateByUrl).not.toHaveBeenCalled();
            expect(mockInwork.markEditing).not.toHaveBeenCalled();
        });

        it('should clear editing mark on destroy', () => {
            spectator.detectChanges();
            spectator.component.ngOnDestroy();

            expect(mockInwork.clearEditing).toHaveBeenCalledWith('Test Article Title');
        });

        it('should clear editing mark on successful save', () => {
            const mockSaveResult: SaveArticleVersionResult = {
                articleId: 123,
                versionId: 999,
                title: 'Test Article Title',
                author: 'Test Author',
                date: new Date('2024-01-15T10:00:00Z'),
                approved: 0,
            };
            articleService.saveArticleVersion.mockReturnValue(of(mockSaveResult));
            spectator.detectChanges();
            spectator.component.contentChanged('new content');

            spectator.component.save();

            expect(mockInwork.clearEditing).toHaveBeenCalledWith('Test Article Title');
        });

        it('should not clear editing mark twice', () => {
            spectator.detectChanges();
            spectator.component.ngOnDestroy();
            spectator.component.ngOnDestroy();

            expect(mockInwork.clearEditing).toHaveBeenCalledTimes(1);
        });

        it('should clear editing mark on cancel without draft', async () => {
            spectator.detectChanges();
            mockDraftEditorService.getDraft.mockResolvedValue(undefined);

            await spectator.component.cancel();

            expect(mockInwork.clearEditing).toHaveBeenCalledWith('Test Article Title');
        });

        it('should not clear editing mark when user chose back from inwork warning', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            confirmationService.open.mockReturnValue(of('back'));
            spectator.detectChanges();

            spectator.component.ngOnDestroy();

            expect(mockInwork.clearEditing).not.toHaveBeenCalled();
        });
    });

    describe('outdated version', () => {
        const OUTDATED = expectObjectLike<ConfirmationConfig>({
            title: 'Устаревшая редакция',
            message: expect.stringContaining('устаревшую версию статьи') as string,
            disableClose: true,
        });
        const OUTDATED_ON_SAVE = expectObjectLike<ConfirmationConfig>({
            title: 'Устаревшая редакция',
            message: expect.stringContaining('У статьи есть более новая редакция') as string,
        });
        const savedVersion: SaveArticleVersionResult = {
            articleId: 123,
            versionId: 999,
            title: 'Test Article Title',
            author: 'Test Author',
            date: new Date('2024-01-15T10:00:00Z'),
            approved: 0,
        };

        it('should open the newest version without a warning', () => {
            spectator.detectChanges();

            expect(articleService.hasNewerVersion).toHaveBeenCalledWith(456, 123, 'articles');
            expect(confirmationService.open).not.toHaveBeenCalled();
            expect(mockInwork.markEditing).toHaveBeenCalled();
        });

        it('should warn on opening an outdated version, marking nothing until answered', () => {
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(NEVER);

            spectator.detectChanges();

            expect(confirmationService.open).toHaveBeenCalledWith(OUTDATED);
            expect(mockInwork.markEditing).not.toHaveBeenCalled();
        });

        it('should let the user edit the outdated version', () => {
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(of('continue'));

            spectator.detectChanges();

            expect(mockInwork.markEditing).toHaveBeenCalledWith('Test Article Title', 456);
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        it('should go back to the version when the user decides not to edit it', () => {
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(of('back'));

            spectator.detectChanges();
            spectator.component.ngOnDestroy();

            expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123/version/456');
            expect(mockInwork.markEditing).not.toHaveBeenCalled();
            expect(mockInwork.clearEditing).not.toHaveBeenCalled();
        });

        it.each([['continue'], ['back'], [undefined]])('should log the answer %s to the warning', answer => {
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(of(answer));
            const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;

            spectator.detectChanges();

            expect(logger.mockLogger.info).toHaveBeenCalledWith('Editing warning answered', {
                title: 'Устаревшая редакция',
                answer,
                versionId: 456,
            });
        });

        it('should warn of the other editor first, then of the outdated version', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(of('continue'));

            spectator.detectChanges();

            expect(confirmationService.open.mock.calls).toEqual([
                [expect.objectContaining({ title: 'Статья редактируется' })],
                [OUTDATED],
            ]);
        });

        it('should not ask about the version once the user gave way to the other editor', () => {
            mockInwork.getActiveEditor.mockReturnValue(of('OtherUser'));
            articleService.hasNewerVersion.mockReturnValue(of(true));
            confirmationService.open.mockReturnValue(of('back'));

            spectator.detectChanges();

            expect(confirmationService.open).toHaveBeenCalledTimes(1);
        });

        it('should open the editor when the check fails: it is a warning, not a gate', () => {
            const error = new HttpErrorResponse({ status: 500 });
            articleService.hasNewerVersion.mockReturnValue(throwError(() => error));
            const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;

            spectator.detectChanges();

            expect(confirmationService.open).not.toHaveBeenCalled();
            expect(mockInwork.markEditing).toHaveBeenCalled();
            expect(logger.mockLogger.error).toHaveBeenCalledWith('Failed to check for a newer version', error);
        });

        describe('on save', () => {
            beforeEach(() => {
                articleService.saveArticleVersion.mockReturnValue(of(savedVersion));
                spectator.detectChanges();
                spectator.component.contentChanged('new content');
                // The version became outdated while it was being edited.
                articleService.hasNewerVersion.mockReturnValue(of(true));
            });

            it('should warn before saving over a newer version', () => {
                confirmationService.open.mockReturnValue(NEVER);

                spectator.component.save();

                expect(confirmationService.open).toHaveBeenCalledWith(OUTDATED_ON_SAVE);
                expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
            });

            it('should save once the user confirms', () => {
                confirmationService.open.mockReturnValue(of('confirm'));

                spectator.component.save();

                expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
                    { versionId: 456, content: 'new content' },
                    'articles',
                );
            });

            it.each([['cancel'], [undefined]])(
                'should stay in the editor, ready to save again, on the answer %s',
                answer => {
                    confirmationService.open.mockReturnValue(of(answer));

                    spectator.component.save();

                    expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
                    expect(spectator.component.isSaving()).toBe(false);
                    expect(spectator.component.editorContent()).toBe('new content');
                    expect(mockDraftEditorService.discardDraft).not.toHaveBeenCalled();
                },
            );

            it('should log a refused save', () => {
                confirmationService.open.mockReturnValue(of('cancel'));
                const logger = spectator.inject(LoggerService) as unknown as MockLoggerService;

                spectator.component.save();

                expect(logger.mockLogger.info).toHaveBeenCalledWith('Save warning answered', {
                    title: 'Устаревшая редакция',
                    answer: 'cancel',
                    versionId: 456,
                });
            });

            it('should not start a second save while the first one is being checked', () => {
                articleService.hasNewerVersion.mockClear().mockReturnValue(NEVER);

                spectator.component.save();
                spectator.component.save();

                expect(spectator.component.isSaving()).toBe(true);
                expect(articleService.hasNewerVersion).toHaveBeenCalledTimes(1);
            });

            it('should lock the text from the click on until the save is refused', () => {
                const isLocked = (): boolean => !!spectator.query('[data-testid="article-edit"][inert]');
                const check = new Subject<boolean>();
                const answer = new Subject<SaveArticleVersionResult>();
                articleService.hasNewerVersion.mockReturnValue(check);
                articleService.saveArticleVersion.mockReturnValue(answer);
                expect(isLocked()).toBe(false);

                spectator.component.save();
                spectator.detectChanges();
                expect(isLocked()).toBe(true);

                check.next(false);
                spectator.detectChanges();
                expect(isLocked()).toBe(true);

                answer.error(new HttpErrorResponse({ status: 500 }));
                spectator.detectChanges();
                expect(isLocked()).toBe(false);
            });

            it('should keep the text locked after the save until the page is left', async () => {
                articleService.hasNewerVersion.mockReturnValue(of(false));
                const left = new Subject<boolean>();
                router.navigateByUrl.mockReturnValue(firstValueFrom(left));

                spectator.component.save();
                expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123');
                expect(spectator.component.isSaving()).toBe(true);

                left.next(false);
                await spectator.fixture.whenStable();
                expect(spectator.component.isSaving()).toBe(false);
            });

            it('should save when the check fails: it is a warning, not a gate', () => {
                articleService.hasNewerVersion.mockReturnValue(
                    throwError(() => new HttpErrorResponse({ status: 500 })),
                );

                spectator.component.save();

                expect(confirmationService.open).not.toHaveBeenCalled();
                expect(articleService.saveArticleVersion).toHaveBeenCalled();
            });

            it('should ask about the text warnings first, then about the version', () => {
                spectator.component.contentChanged('== ((ссылка)) ==');
                confirmationService.open.mockReturnValue(of('confirm'));

                spectator.component.save();

                expect(confirmationService.open.mock.calls).toEqual([
                    [expect.objectContaining({ title: 'Предупреждения в тексте' })],
                    [OUTDATED_ON_SAVE],
                ]);
                expect(articleService.saveArticleVersion).toHaveBeenCalledTimes(1);
            });
        });
    });

    describe('cancel method', () => {
        it('should navigate immediately when no draft exists', async () => {
            spectator.detectChanges();
            mockDraftEditorService.getDraft.mockResolvedValue(undefined);

            await spectator.component.cancel();

            expect(confirmationService.open).not.toHaveBeenCalled();
            expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123/version/456');
        });

        it('should ask before discarding edits the debounced draft write has not stored yet', async () => {
            spectator.detectChanges();
            mockDraftEditorService.getDraft.mockResolvedValue(undefined);
            confirmationService.open.mockReturnValue(of('cancel'));
            spectator.component.contentChanged('fresh edit');

            await spectator.component.cancel();

            expect(confirmationService.open).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Удалить черновик?', disableClose: true }),
            );
            expect(mockDraftEditorService.discardDraft).not.toHaveBeenCalled();
            expect(router.navigate).not.toHaveBeenCalled();
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });

        it('should show confirm dialog when draft exists', async () => {
            spectator.detectChanges();
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'x', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('confirm'));

            await spectator.component.cancel();

            expect(confirmationService.open).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Удалить черновик?', disableClose: true }),
            );
        });

        it('should discard and navigate when user confirms', async () => {
            spectator.detectChanges();
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'x', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('confirm'));

            await spectator.component.cancel();

            expect(mockDraftEditorService.discardDraft).toHaveBeenCalledWith(DRAFT_ROUTE);
            expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/123/version/456');
        });

        it('should stay on page when user cancels', async () => {
            spectator.detectChanges();
            const draft = { userId: 'u1', route: DRAFT_ROUTE, title: 'Test', text: 'x', time: 1000 };
            mockDraftEditorService.getDraft.mockResolvedValue(draft);
            confirmationService.open.mockReturnValue(of('cancel'));

            await spectator.component.cancel();

            expect(mockDraftEditorService.discardDraft).not.toHaveBeenCalled();
            expect(router.navigate).not.toHaveBeenCalled();
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });
    });
});

describe('PageEditComponent in create mode', () => {
    const CREATE_DRAFT_ROUTE = '/articles/find/НОВАЯ СТАТЬЯ/edit';
    const createSession: PageEditSession = {
        kind: 'articles',
        mode: 'create',
        articleId: 0,
        versionId: 0,
        title: 'НОВАЯ СТАТЬЯ',
        content: '',
        exitUrl: '/articles/find/%D0%9D%D0%9E%D0%92%D0%90%D0%AF%20%D0%A1%D0%A2%D0%90%D0%A2%D0%AC%D0%AF',
        draftKey: CREATE_DRAFT_ROUTE,
    };
    const mockCreateResult: SaveArticleVersionResult = {
        articleId: 555,
        versionId: 777,
        title: 'НОВАЯ СТАТЬЯ',
        author: 'Test Author',
        date: new Date('2024-01-15T10:00:00Z'),
        approved: 0,
    };

    let spectator: Spectator<PageEditComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let notificationService: SpyObject<NotificationService>;
    let router: jest.Mocked<Router>;

    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [
            mockLoggerProvider(),
            readerAuth,
            {
                provide: ActivatedRoute,
                useValue: { snapshot: { data: { session: createSession } } },
            },
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        mockDraftEditorService.getDraft.mockResolvedValue(undefined);
        mockDraftEditorService.hasActiveSession.mockReturnValue(false);
        mockDraftEditorService.discardDraft.mockClear();
        mockInwork.getActiveEditor.mockClear().mockReturnValue(of(undefined));
        mockInwork.markEditing.mockClear().mockReturnValue(of(undefined));
        mockInwork.clearEditing.mockClear().mockReturnValue(of(undefined));
        spectator = createComponent();
        articleService = spectator.inject(ArticleService);
        articleService.hasNewerVersion.mockReturnValue(of(false));
        notificationService = spectator.inject(NotificationService);
        router = spectator.inject(Router);
        router.navigateByUrl.mockResolvedValue(true);
        articleService.createArticle.mockReturnValue(of(mockCreateResult));
    });

    it('should start with empty content', () => {
        spectator.detectChanges();

        expect(spectator.component.editorContent()).toBe('');
        expect(spectator.component.articleId()).toBe(0);
    });

    it('should use the find route for drafts', () => {
        spectator.detectChanges();

        expect(mockDraftEditorService.getDraft).toHaveBeenCalledWith(CREATE_DRAFT_ROUTE);
    });

    it('should refuse to save empty content', () => {
        spectator.detectChanges();

        spectator.component.save();

        expect(notificationService.info).toHaveBeenCalledWith('Введите текст статьи');
        expect(articleService.createArticle).not.toHaveBeenCalled();
    });

    it('should create the article instead of saving a version', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Текст новой статьи');

        spectator.component.save();

        expect(articleService.createArticle).toHaveBeenCalledWith({
            title: 'НОВАЯ СТАТЬЯ',
            content: 'Текст новой статьи',
            info: 'Новая статья',
        });
        expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
    });

    it('should not look for a newer version of a page that does not exist yet', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Текст новой статьи');

        spectator.component.save();

        expect(articleService.hasNewerVersion).not.toHaveBeenCalled();
    });

    it('should navigate to the created article', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Текст новой статьи');

        spectator.component.save();

        expect(notificationService.success).toHaveBeenCalledWith('Статья создана');
        expect(router.navigateByUrl).toHaveBeenCalledWith('/articles/555');
    });

    it('should keep the draft and stay in the editor on a duplicate title', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Текст новой статьи');
        const error = new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: {
                success: false,
                error: 'Статья с таким названием уже существует',
                errorCode: 'DUPLICATE_TITLE',
                data: { articleId: 321 },
            },
        });
        articleService.createArticle.mockReturnValue(throwError(() => error));

        spectator.component.save();

        // Concurrent creation — warn the text is unsaved, but don't discard the
        // draft or bounce the user away, so they can copy their content out.
        expect(notificationService.error).toHaveBeenCalledWith(
            'Статья с таким названием уже создана. Ваш текст не сохранён — скопируйте его при необходимости.',
        );
        expect(router.navigate).not.toHaveBeenCalled();
        expect(router.navigateByUrl).not.toHaveBeenCalled();
        expect(mockDraftEditorService.discardDraft).not.toHaveBeenCalled();
    });

    it('should stay in the editor on other create errors', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Текст новой статьи');
        const error = new HttpErrorResponse({
            status: 403,
            statusText: 'Forbidden',
            error: { error: 'Превышен лимит правок' },
        });
        articleService.createArticle.mockReturnValue(throwError(() => error));

        spectator.component.save();

        expect(notificationService.error).toHaveBeenCalledWith('Превышен лимит правок');
        expect(router.navigate).not.toHaveBeenCalled();
        expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should cancel back to the find page', async () => {
        spectator.detectChanges();
        mockDraftEditorService.getDraft.mockResolvedValue(undefined);

        await spectator.component.cancel();

        expect(router.navigateByUrl).toHaveBeenCalledWith(createSession.exitUrl);
    });
});

describe.each([
    ['not-found', 'Версия не найдена'],
    ['load-error', 'Ошибка загрузки версии'],
])('PageEditComponent when the session resolved to %s', (session, message) => {
    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, Router, ConfirmationService],
        componentProviders: [
            { provide: LinksService, useValue: { getLinkStatuses: jest.fn() } },
            { provide: DraftEditorService, useValue: mockDraftEditorService },
            mockInworkServiceProvider,
        ],
        providers: [
            mockLoggerProvider(),
            {
                provide: ActivatedRoute,
                useValue: { snapshot: { data: { session } } },
            },
        ],
    });

    it('should say what went wrong', () => {
        const spectator = createComponent();

        expect(spectator.component.error()).toBe(message);
    });

    it('should navigate to home on cancel', async () => {
        const spectator = createComponent();
        const router = spectator.inject(Router) as jest.Mocked<Router>;

        await spectator.component.cancel();

        expect(router.navigate).toHaveBeenCalledWith(['/']);
    });
});

describe('PageEditComponent on a news version', () => {
    let spectator: Spectator<PageEditComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let notificationService: SpyObject<NotificationService>;
    let router: jest.Mocked<Router>;
    let confirmationService: jest.Mocked<ConfirmationService>;

    const newsSession = toEditSession(
        createMockArticle({ articleId: 7, versionId: 70, title: 'Новость', content: 'Текст новости' }),
        'news',
    );

    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [mockLoggerProvider(), createMockActivatedRoute(newsSession), readerAuth],
        detectChanges: false,
    });

    beforeEach(() => {
        mockDraftEditorService.getDraft.mockClear().mockResolvedValue(undefined);
        mockDraftEditorService.hasActiveSession.mockReturnValue(false);
        mockDraftEditorService.discardDraft.mockClear();
        mockDraftEditorService.onContentChanged.mockClear();
        mockInwork.getActiveEditor.mockClear().mockReturnValue(of(undefined));
        mockInwork.markEditing.mockClear().mockReturnValue(of(undefined));
        mockInwork.clearEditing.mockClear().mockReturnValue(of(undefined));
        spectator = createComponent();
        articleService = spectator.inject(ArticleService);
        articleService.hasNewerVersion.mockReturnValue(of(false));
        notificationService = spectator.inject(NotificationService);
        router = spectator.inject(Router);
        router.navigateByUrl.mockResolvedValue(true);
        confirmationService = spectator.inject(ConfirmationService);
        articleService.saveArticleVersion.mockReturnValue(
            of({ articleId: 7, versionId: 71, title: 'Новость', author: 'a', date: new Date(), approved: 0 }),
        );
    });

    it('shows a reader who does not moderate no title or day fields', () => {
        spectator.detectChanges();

        expect(spectator.query(NewsFieldsComponent)).toBeNull();
    });

    it('saves the news version through the news endpoints and opens the news item', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Новый текст');

        spectator.component.save();

        expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
            { versionId: 70, content: 'Новый текст' },
            'news',
        );
        expect(notificationService.success).toHaveBeenCalledWith('Новость сохранена');
        expect(router.navigateByUrl).toHaveBeenCalledWith('/news/7');
    });

    it('warns of an outdated news version on opening and on saving, naming it as one', () => {
        articleService.hasNewerVersion.mockReturnValue(of(true));
        confirmationService.open.mockReturnValueOnce(of('continue')).mockReturnValueOnce(of('confirm'));

        spectator.detectChanges();
        spectator.component.contentChanged('Новый текст');
        spectator.component.save();

        expect(articleService.hasNewerVersion).toHaveBeenCalledWith(70, 7, 'news');
        expect(confirmationService.open.mock.calls.map(([config]) => config.message)).toEqual([
            expect.stringContaining('устаревшую версию новости'),
            expect.stringContaining('У новости есть более новая редакция'),
        ]);
        expect(articleService.saveArticleVersion).toHaveBeenCalled();
    });

    it('keeps its draft under the news version', () => {
        spectator.detectChanges();
        spectator.component.contentChanged('Новый текст');

        expect(mockDraftEditorService.onContentChanged).toHaveBeenCalledWith({
            route: '/news/7/version/70/edit',
            title: 'Новость',
            text: 'Новый текст',
        });
    });

    it('marks nothing as in work: the editing marks are kept for articles only', () => {
        spectator.detectChanges();
        spectator.component.ngOnDestroy();

        expect(mockInwork.getActiveEditor).not.toHaveBeenCalled();
        expect(mockInwork.markEditing).not.toHaveBeenCalled();
        expect(mockInwork.clearEditing).not.toHaveBeenCalled();
    });

    it('goes back to the news version on cancel', async () => {
        spectator.detectChanges();

        await spectator.component.cancel();

        expect(router.navigateByUrl).toHaveBeenCalledWith('/news/7/version/70');
        expect(confirmationService.open).not.toHaveBeenCalled();
    });
});

describe('PageEditComponent creating a news item', () => {
    let spectator: Spectator<PageEditComponent>;
    let newsService: jest.Mocked<NewsService>;
    let notificationService: SpyObject<NotificationService>;
    let router: jest.Mocked<Router>;

    const topics = [
        { id: 3, title: 'Церковь' },
        { id: 5, title: 'Общество' },
    ];
    const createSession: PageEditSession = {
        kind: 'news',
        mode: 'create',
        articleId: 0,
        versionId: 0,
        title: '',
        content: '',
        exitUrl: '/history/news',
        draftKey: '/news/new',
        newsTopics: topics,
    };

    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NewsService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [mockLoggerProvider(), createMockActivatedRoute(createSession), readerAuth],
        detectChanges: false,
    });

    const fields = (): NewsFieldsComponent | null => spectator.query(NewsFieldsComponent);
    const fill = (title: string, topic: number | undefined, content: string): void => {
        spectator.component.onNewsFields({ title, newsDate: '2026-11-05', topic });
        spectator.component.contentChanged(content);
    };

    beforeEach(() => {
        jest.useFakeTimers({ now: new Date(2026, 10, 5, 12, 0), doNotFake: ['queueMicrotask', 'nextTick'] });
        mockDraftEditorService.getDraft.mockClear().mockResolvedValue(undefined);
        mockDraftEditorService.hasActiveSession.mockReturnValue(false);
        mockDraftEditorService.onContentChanged.mockClear();
        mockInwork.getActiveEditor.mockClear().mockReturnValue(of(undefined));
        spectator = createComponent();
        newsService = spectator.inject(NewsService);
        notificationService = spectator.inject(NotificationService);
        router = spectator.inject(Router);
        router.navigateByUrl.mockResolvedValue(true);
        newsService.createNews.mockReturnValue(
            of({ articleId: 7, versionId: 70, title: 'Новость', author: 'a', date: new Date(), approved: 0 }),
        );
        spectator.detectChanges();
    });

    afterEach(() => jest.useRealTimers());

    it('asks for the title and the day — today by default — above the text', () => {
        expect(fields()?.value()).toEqual({ title: '', newsDate: '2026-11-05', topic: undefined });
    });

    it('asks for the section the way an article asks for its dictionaries, in the sidebar', () => {
        const section = spectator.query(NewsTopicSidebarActionComponent);
        expect(section?.topics()).toEqual(topics);
        expect(section?.selected()).toBeUndefined();

        section?.picked.emit(5);
        spectator.detectChanges();

        expect(spectator.component.newsFields().topic).toBe(5);
        expect(spectator.query(NewsTopicSidebarActionComponent)?.selected()).toBe(5);
    });

    it('locks the section while the news item is being created', () => {
        newsService.createNews.mockReturnValue(NEVER);
        fill('Новость', 3, 'Текст');

        spectator.component.save();
        spectator.detectChanges();

        expect(spectator.query(NewsTopicSidebarActionComponent)?.busy()).toBe(true);
    });

    it('creates the news item from the fields and the text, then opens it', () => {
        fill('  Новость  ', 3, 'Текст');

        spectator.component.save();

        expect(newsService.createNews).toHaveBeenCalledWith({
            title: 'Новость',
            newsDate: '2026-11-05',
            topic: 3,
            content: 'Текст',
            info: 'Новая новость',
        });
        expect(notificationService.success).toHaveBeenCalledWith('Новость создана');
        expect(router.navigateByUrl).toHaveBeenCalledWith('/news/7');
    });

    it.each([
        ['a title', '', 3, 'Текст', 'Введите заголовок новости'],
        ['a section', 'Новость', undefined, 'Текст', 'Выберите раздел новости'],
        ['a text', 'Новость', 3, '  ', 'Введите текст новости'],
    ])('asks for %s before creating', (_case, title, topic, content, message) => {
        fill(title, topic, content);

        spectator.component.save();

        expect(notificationService.info).toHaveBeenCalledWith(message);
        expect(newsService.createNews).not.toHaveBeenCalled();
    });

    it('asks for the day before creating', () => {
        spectator.component.onNewsFields({ title: 'Новость', newsDate: '', topic: 3 });
        spectator.component.contentChanged('Текст');

        spectator.component.save();

        expect(notificationService.info).toHaveBeenCalledWith('Укажите дату новости');
        expect(newsService.createNews).not.toHaveBeenCalled();
    });

    it('keeps its draft under /news/new, named by the title typed', () => {
        fill('Новость', 3, 'Текст');

        expect(mockDraftEditorService.onContentChanged).toHaveBeenLastCalledWith({
            route: '/news/new',
            title: 'Новость',
            text: 'Текст',
        });
    });

    it('goes back to the news history on cancel', async () => {
        await spectator.component.cancel();

        expect(router.navigateByUrl).toHaveBeenCalledWith('/history/news');
    });

    it('asks before cancel discards a title, a day or a section typed with no text yet', async () => {
        const confirmation = spectator.inject(ConfirmationService);
        confirmation.open.mockReturnValue(of('cancel'));
        spectator.component.onNewsFields({ title: 'Новость', newsDate: '2026-11-05', topic: undefined });

        await spectator.component.cancel();

        expect(confirmation.open).toHaveBeenCalled();
        expect(router.navigateByUrl).not.toHaveBeenCalled();
    });
});

describe('PageEditComponent on a news version, for a moderator', () => {
    let spectator: Spectator<PageEditComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let newsService: jest.Mocked<NewsService>;
    let notificationService: SpyObject<NotificationService>;
    let router: jest.Mocked<Router>;

    const newsSession = toEditSession(
        createMockArticle({
            articleId: 7,
            versionId: 70,
            title: 'Новость',
            content: 'Текст',
            newsDate: new Date(2026, 10, 4),
        }),
        'news',
    );

    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NewsService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [mockLoggerProvider(), createMockActivatedRoute(newsSession), moderatorAuth],
        detectChanges: false,
    });

    const fields = (): NewsFieldsComponent | null => spectator.query(NewsFieldsComponent);

    beforeEach(() => {
        mockDraftEditorService.getDraft.mockClear().mockResolvedValue(undefined);
        spectator = createComponent();
        articleService = spectator.inject(ArticleService);
        articleService.hasNewerVersion.mockReturnValue(of(false));
        newsService = spectator.inject(NewsService);
        notificationService = spectator.inject(NotificationService);
        router = spectator.inject(Router);
        router.navigateByUrl.mockResolvedValue(true);
        articleService.saveArticleVersion.mockReturnValue(
            of({ articleId: 7, versionId: 71, title: 'Новость', author: 'a', date: new Date(), approved: 0 }),
        );
        newsService.updateMeta.mockReturnValue(
            of({ articleId: 7, title: 'Другая', newsDate: new Date(2026, 10, 6), topics: [3] }),
        );
        spectator.detectChanges();
    });

    it('shows the title and the day of the news item, the section staying on its page', () => {
        expect(fields()?.value()).toEqual({ title: 'Новость', newsDate: '2026-11-04', topic: undefined });
        expect(spectator.query(NewsTopicSidebarActionComponent)).toBeNull();
    });

    it('saves a changed title and day alone through the meta, then opens the news item', () => {
        spectator.component.onNewsFields({ title: '  Другая  ', newsDate: '2026-11-06', topic: undefined });

        spectator.component.save();

        expect(newsService.updateMeta).toHaveBeenCalledWith(7, { title: 'Другая', newsDate: '2026-11-06' });
        expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
        expect(notificationService.success).toHaveBeenCalledWith('Новость сохранена');
        expect(router.navigateByUrl).toHaveBeenCalledWith('/news/7');
    });

    it('saves a changed title alone without a word about a newer version: no text is replaced', () => {
        const confirmation = spectator.inject(ConfirmationService);
        articleService.hasNewerVersion.mockReturnValue(of(true));
        spectator.component.onNewsFields({ title: 'Другая', newsDate: '2026-11-04', topic: undefined });

        spectator.component.save();

        expect(confirmation.open).not.toHaveBeenCalled();
        expect(newsService.updateMeta).toHaveBeenCalled();
    });

    it('locks the title and the day while a save is on its way', () => {
        const isLocked = (): boolean => !!spectator.query('[data-testid="news-title-input"]')?.closest('[inert]');
        const check = new Subject<boolean>();
        articleService.hasNewerVersion.mockReturnValue(check);
        spectator.component.contentChanged('Новый текст');
        spectator.detectChanges();
        expect(isLocked()).toBe(false);

        spectator.component.save();
        spectator.detectChanges();

        expect(isLocked()).toBe(true);
    });

    it('saves neither the title nor the text when the user backs off from an outdated version', () => {
        const confirmation = spectator.inject(ConfirmationService);
        confirmation.open.mockReturnValue(of('cancel'));
        articleService.hasNewerVersion.mockReturnValue(of(true));
        spectator.component.onNewsFields({ title: 'Другая', newsDate: '2026-11-04', topic: undefined });
        spectator.component.contentChanged('Новый текст');

        spectator.component.save();

        expect(newsService.updateMeta).not.toHaveBeenCalled();
        expect(articleService.saveArticleVersion).not.toHaveBeenCalled();
    });

    it('saves the meta first, then the text, when both changed', () => {
        spectator.component.onNewsFields({ title: 'Другая', newsDate: '2026-11-04', topic: undefined });
        spectator.component.contentChanged('Новый текст');

        spectator.component.save();

        expect(newsService.updateMeta).toHaveBeenCalledWith(7, { title: 'Другая' });
        expect(articleService.saveArticleVersion).toHaveBeenCalledWith(
            { versionId: 70, content: 'Новый текст' },
            'news',
        );
        expect(newsService.updateMeta.mock.invocationCallOrder[0]).toBeLessThan(
            articleService.saveArticleVersion.mock.invocationCallOrder[0],
        );
    });

    it('saves the text alone when the title and the day stay', () => {
        spectator.component.contentChanged('Новый текст');

        spectator.component.save();

        expect(newsService.updateMeta).not.toHaveBeenCalled();
        expect(articleService.saveArticleVersion).toHaveBeenCalled();
    });

    it('has nothing to save when nothing changed', () => {
        spectator.component.save();

        expect(notificationService.info).toHaveBeenCalledWith('Нет изменений для сохранения');
        expect(newsService.updateMeta).not.toHaveBeenCalled();
    });

    it('asks for a title before saving', () => {
        spectator.component.onNewsFields({ title: ' ', newsDate: '2026-11-04', topic: undefined });

        spectator.component.save();

        expect(notificationService.info).toHaveBeenCalledWith('Введите заголовок новости');
        expect(newsService.updateMeta).not.toHaveBeenCalled();
    });
});

describe('PageEditComponent on an undated news version, for a moderator', () => {
    let spectator: Spectator<PageEditComponent>;
    let articleService: jest.Mocked<ArticleService>;
    let newsService: jest.Mocked<NewsService>;

    const createComponent = createComponentFactory({
        component: PageEditComponent,
        mocks: [ArticleService, NewsService, NotificationService, Router, ConfirmationService],
        componentProviders: [mockLinksServiceProvider, mockDraftEditorServiceProvider, mockInworkServiceProvider],
        providers: [
            mockLoggerProvider(),
            createMockActivatedRoute(
                toEditSession(
                    createMockArticle({ articleId: 7, versionId: 70, title: 'Новость', content: 'Текст' }),
                    'news',
                ),
            ),
            moderatorAuth,
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        mockDraftEditorService.getDraft.mockClear().mockResolvedValue(undefined);
        spectator = createComponent();
        articleService = spectator.inject(ArticleService);
        articleService.hasNewerVersion.mockReturnValue(of(false));
        newsService = spectator.inject(NewsService);
        articleService.saveArticleVersion.mockReturnValue(
            of({ articleId: 7, versionId: 71, title: 'Новость', author: 'a', date: new Date(), approved: 0 }),
        );
        spectator.detectChanges();
    });

    it('saves a text-only edit, leaving the item undated', () => {
        spectator.component.contentChanged('Новый текст');

        spectator.component.save();

        expect(articleService.saveArticleVersion).toHaveBeenCalled();
        expect(newsService.updateMeta).not.toHaveBeenCalled();
    });
});
