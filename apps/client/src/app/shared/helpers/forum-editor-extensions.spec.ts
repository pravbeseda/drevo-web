import { forumEditorExtensions, messageEditKeymap } from './forum-editor-extensions';
import { defaultKeymap } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';

describe('forumEditorExtensions', () => {
    let view: EditorView;
    const submit = jest.fn();

    beforeEach(() => {
        submit.mockReset();
        view = new EditorView({
            state: EditorState.create({ extensions: forumEditorExtensions('Сообщение', submit) }),
            parent: document.body,
        });
    });

    afterEach(() => view.destroy());

    it('sends on Ctrl+Enter', () => {
        const handled = runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }), 'editor');

        expect(handled).toBe(true);
        expect(submit).toHaveBeenCalledTimes(1);
    });

    it('leaves a plain Enter to the text', () => {
        runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor');

        expect(submit).not.toHaveBeenCalled();
    });

    it('hints what the empty field is for', () => {
        expect(view.dom.querySelector('.cm-placeholder')?.textContent).toBe('Сообщение');
    });
});

describe('messageEditKeymap', () => {
    let view: EditorView;
    const openLast = jest.fn<boolean, []>();
    const leave = jest.fn<boolean, []>();

    const press = (key: string): boolean => runScopeHandlers(view, new KeyboardEvent('keydown', { key }), 'editor');

    beforeEach(() => {
        openLast.mockReset().mockReturnValue(true);
        leave.mockReset().mockReturnValue(true);
        view = new EditorView({
            state: EditorState.create({
                doc: 'Текст',
                extensions: [keymap.of(defaultKeymap), messageEditKeymap(openLast, leave)],
            }),
            parent: document.body,
        });
    });

    afterEach(() => view.destroy());

    it('opens the last message on ↑', () => {
        expect(press('ArrowUp')).toBe(true);
        expect(openLast).toHaveBeenCalledTimes(1);
        expect(leave).not.toHaveBeenCalled();
    });

    it('leaves the edit on Esc', () => {
        expect(press('Escape')).toBe(true);
        expect(leave).toHaveBeenCalledTimes(1);
        expect(openLast).not.toHaveBeenCalled();
    });

    it('leaves Esc to a selection in the text before the edit', () => {
        view.dispatch({ selection: { anchor: 0, head: 5 } });

        press('Escape');
        expect(leave).not.toHaveBeenCalled();

        press('Escape');
        expect(leave).toHaveBeenCalledTimes(1);
    });

    it('keeps the Esc that leaves the edit from the page, where it would close the question it opened', () => {
        const heard = jest.fn();
        document.body.addEventListener('keydown', heard);
        const pressEscape = (): boolean =>
            view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

        pressEscape();
        expect(leave).toHaveBeenCalledTimes(1);
        expect(heard).not.toHaveBeenCalled();

        leave.mockReturnValue(false);
        pressEscape();
        expect(heard).toHaveBeenCalledTimes(1);
        document.body.removeEventListener('keydown', heard);
    });

    it('leaves ↑ to the text when there is nothing to open', () => {
        openLast.mockReturnValue(false);
        view.dispatch({ selection: { anchor: 5 } });

        press('ArrowUp');

        expect(view.state.selection.main.head).toBe(0);
    });
});
