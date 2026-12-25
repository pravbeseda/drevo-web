import { TOOLBAR_GROUPS } from './editor-toolbar.config';
import { EditorFactoryService } from '../../services/editor-factory/editor-factory.service';
import { Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { EditorComponent } from './editor.component';

describe('EditorComponent', () => {
    let spectator: Spectator<EditorComponent>;
    let createStateSpy: jest.SpyInstance;

    const createComponent = createComponentFactory({
        component: EditorComponent,
        detectChanges: false,
    });

    beforeEach(() => {
        spectator = createComponent({ props: { content: '' } });
        const editorFactory = spectator.debugElement.injector.get(EditorFactoryService);
        createStateSpy = jest.spyOn(editorFactory, 'createState').mockReturnValue(EditorState.create({}));
    });

    it('should create', () => {
        spectator.detectChanges();
        expect(spectator.component).toBeTruthy();
    });

    it('should pass customExtensions to EditorFactoryService.createState', () => {
        spectator.setInput('customExtensions', [EditorView.lineWrapping]);
        spectator.detectChanges();

        expect(createStateSpy).toHaveBeenCalledWith('', [EditorView.lineWrapping]);
    });

    it('should pass empty array by default for customExtensions', () => {
        spectator.detectChanges();

        expect(createStateSpy).toHaveBeenCalledWith('', []);
    });

    it('should put the cursor in the field on focus()', () => {
        const focus = jest.spyOn(EditorView.prototype, 'focus');
        spectator.detectChanges();

        spectator.component.focus();

        expect(focus).toHaveBeenCalledTimes(1);
        focus.mockRestore();
    });

    it('should put the cursor after the text on moveCursorToEnd()', () => {
        createStateSpy.mockReturnValue(EditorState.create({ doc: 'Первая\nВторая' }));
        const dispatch = jest.spyOn(EditorView.prototype, 'dispatch');
        spectator.detectChanges();

        spectator.component.moveCursorToEnd();

        expect(dispatch).toHaveBeenLastCalledWith({ selection: { anchor: 13 }, scrollIntoView: true });
        dispatch.mockRestore();
    });

    describe('height', () => {
        it('should fill its container by default', () => {
            spectator.detectChanges();

            expect(spectator.element).not.toHaveClass('editor--auto-height');
        });

        it('should grow with its content when autoHeight is set', () => {
            spectator.setInput('autoHeight', true);
            spectator.detectChanges();

            expect(spectator.element).toHaveClass('editor--auto-height');
        });
    });

    describe('frame', () => {
        it('should keep its side borders, lint gutter and focus outline by default', () => {
            spectator.detectChanges();

            expect(spectator.element).not.toHaveClass('editor--frameless');
        });

        it('should drop them when frameless is set', () => {
            spectator.setInput('frameless', true);
            spectator.detectChanges();

            expect(spectator.element).toHaveClass('editor--frameless');
        });
    });

    describe('toolbar', () => {
        it('should render toolbar by default', () => {
            spectator.detectChanges();

            expect(spectator.query('.editor-toolbar')).toBeTruthy();
        });

        it('should hide toolbar when showToolbar is false', () => {
            spectator.setInput('showToolbar', false);
            spectator.detectChanges();

            expect(spectator.query('.editor-toolbar')).toBeFalsy();
        });

        it('should render all toolbar action buttons', () => {
            spectator.detectChanges();

            const expectedCount = TOOLBAR_GROUPS.reduce((sum, g) => sum + g.actions.length, 0);
            const buttons = spectator.queryAll('[data-testid^="toolbar-"]');
            expect(buttons.length).toBe(expectedCount);
        });

        it('should render custom actions', () => {
            const callback = jest.fn();
            spectator.setInput('customActions', [{ icon: 'test_icon', tooltip: 'Test', callback }]);
            spectator.detectChanges();

            const customButton = spectator.query('[data-testid="toolbar-custom-test_icon"]');
            expect(customButton).toBeTruthy();
        });

        it('should call custom action callback on click', () => {
            const callback = jest.fn();
            spectator.setInput('customActions', [{ icon: 'test_icon', tooltip: 'Test', callback }]);
            spectator.detectChanges();

            spectator.click('[data-testid="toolbar-custom-test_icon"]');
            expect(callback).toHaveBeenCalledTimes(1);
        });

        it('should not render custom actions section when empty', () => {
            spectator.detectChanges();

            expect(spectator.query('[data-testid^="toolbar-custom-"]')).toBeFalsy();
        });
    });
});
