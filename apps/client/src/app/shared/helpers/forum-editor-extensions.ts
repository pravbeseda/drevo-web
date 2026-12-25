import { Extension, Prec } from '@codemirror/state';
import { keymap, placeholder } from '@codemirror/view';

/** The shortcut that sends a forum message, in CodeMirror's notation. */
export const FORUM_SEND_KEY = 'Mod-Enter';

/**
 * What the forum's editor adds to the wiki one: a hint in the empty field and
 * Ctrl/⌘+Enter to send — ahead of the editor's own Enter, which continues lists.
 */
export function forumEditorExtensions(hint: string, submit: () => void): Extension[] {
    return [
        placeholder(hint),
        Prec.highest(
            keymap.of([
                {
                    key: FORUM_SEND_KEY,
                    run: () => {
                        submit();
                        return true;
                    },
                },
            ]),
        ),
    ];
}

/**
 * ↑ opens the reader's last message for editing and Esc leaves the edit; a
 * command that answers `false` leaves the key alone. ↑ runs ahead of the
 * field's own, which takes the key even in an empty field; Esc runs after it,
 * so it closes the search panel or drops a selection first. The Esc that
 * leaves goes no further: the question it opens would take it for its own.
 */
export function messageEditKeymap(openLast: () => boolean, leave: () => boolean): Extension {
    return [
        Prec.highest(keymap.of([{ key: 'ArrowUp', run: openLast }])),
        Prec.low(keymap.of([{ key: 'Escape', run: leave, stopPropagation: true }])),
    ];
}
