import { CmDiffEditorComponent, CmDiffMode } from '../../cm-diff-editor/cm-diff-editor.component';
import { CmSurface } from './cm-surface';
import { TextMark } from './remark-surface';
import { EditorView } from '@codemirror/view';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { RemarkQuote } from '@drevo-web/shared';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const UNCHANGED = Array.from({ length: 12 }, (_, index) => `Строка номер ${index + 1}`);
/** The first line differs by a figure and a word, the last one is rewritten, and the line before it is gone. */
const OLDER = [
    'Храм построен в 1850 году у старой реки.',
    ...UNCHANGED,
    'Лишняя строка',
    'Сгорел весной, отстроен',
].join('\n');
const NEWER = ['Храм построен в 1852 году у реки.', ...UNCHANGED, 'Полностью другой текст в конце'].join('\n');
const OLDER_ID = 690;
const NEWER_ID = 700;

describe('CmSurface', () => {
    let spectator: Spectator<CmDiffEditorComponent>;
    let surface: CmSurface;
    const pressed = jest.fn();
    const createComponent = createComponentFactory({
        component: CmDiffEditorComponent,
        providers: [mockLoggerProvider()],
    });

    const create = (mode: CmDiffMode, older = OLDER, newer = NEWER): void => {
        spectator = createComponent({ props: { oldText: older, newText: newer, mode } });
        surface = new CmSurface(spectator.component.panes()!, {
            older: { versionId: OLDER_ID, text: older },
            newer: { versionId: NEWER_ID, text: newer },
        });
    };
    const quote = (versionId: number, words: string, text = versionId === OLDER_ID ? OLDER : NEWER): RemarkQuote => {
        const from = text.indexOf(words);
        return { text: words, place: { versionId, from, to: from + words.length } };
    };
    const mark = (key: string, sought: RemarkQuote): TextMark => ({
        key,
        label: '1',
        title: 'Замечание 1',
        isDraft: false,
        ...surface.find(sought)!,
    });
    const marksOf = (key: string, root: Element = spectator.element): readonly HTMLElement[] => [
        ...root.querySelectorAll<HTMLElement>(`[data-testid="remark-mark"][data-key="${key}"]`),
    ];
    const marked = (key: string, root?: Element): string =>
        marksOf(key, root)
            .map(element => element.textContent)
            .join('');
    const panes = (): readonly Element[] => spectator.queryAll('.cm-editor');

    /** Selects from the first to the last of the words as they are drawn. */
    const read = (first: string, last = first, root: Element = spectator.element): RemarkQuote | undefined => {
        const nodes: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            nodes.push(walker.currentNode as Text);
        }
        const start = nodes.find(node => node.data.includes(first))!;
        const end = nodes.find(node => node.data.includes(last))!;
        const range = document.createRange();
        range.setStart(start, start.data.indexOf(first));
        range.setEnd(end, end.data.indexOf(last) + last.length);
        return surface.read(getSelection()!, range);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        Element.prototype.scrollIntoView = jest.fn();
    });
    afterEach(() => jest.restoreAllMocks());

    describe('in one column', () => {
        it('should mark words of the newer text, with a badge behind them', () => {
            create('unified');

            const keys = surface.paint([mark('remark-1', quote(NEWER_ID, '1852 году'))], pressed);

            expect(marked('remark-1')).toBe('1852 году');
            expect(keys).toEqual(new Set(['remark-1']));
            const badge = spectator.query<HTMLElement>('[data-testid="remark-badge"]');
            expect(badge).toHaveAttribute('data-label', '1');
            badge?.click();
            expect(pressed).toHaveBeenCalledWith('remark-1');
        });

        it('should mark a removed word that stands within its line', () => {
            create('unified');

            surface.paint([mark('remark-1', quote(OLDER_ID, 'старой'))], pressed);

            expect(marked('remark-1')).toBe('старой');
            expect(marksOf('remark-1')[0].closest('.cm-deletedText')).toBeTruthy();
            expect(spectator.queryAll('[data-testid="remark-badge"]')).toHaveLength(1);
        });

        // The editor compares by letters: of 1850 and 1852 it shows the last figure alone as removed.
        it('should mark what is left of the words around the removed letters as well', () => {
            create('unified');

            surface.paint([mark('remark-1', quote(OLDER_ID, 'в 1850 году'))], pressed);

            expect(marksOf('remark-1').map(element => element.textContent)).toEqual(['в 185', '0', ' году']);
            expect(spectator.queryAll('[data-testid="remark-badge"]')).toHaveLength(1);
            const upToBadge = document.createRange();
            upToBadge.setStart(spectator.query('.cm-line')!, 0);
            upToBadge.setEndBefore(spectator.query('[data-testid="remark-badge"]')!);
            expect(upToBadge.toString()).toMatch(/ году$/);
        });

        it('should mark words of an old line that stands over the new one', () => {
            create('unified');

            surface.paint([mark('remark-1', quote(OLDER_ID, 'Лишняя строка\nСгорел'))], pressed);

            expect(marked('remark-1')).toBe('Лишняя строкаСгорел');
            expect(marksOf('remark-1').every(element => element.closest('.cm-deletedChunk'))).toBe(true);
            expect(spectator.queryAll('[data-testid="remark-badge"]')).toHaveLength(1);
        });

        it('should mark words of the older version that did not change in the newer text', () => {
            create('unified');

            surface.paint([mark('remark-1', quote(OLDER_ID, 'году у'))], pressed);

            expect(marked('remark-1')).toBe('году у');
            expect(marksOf('remark-1')[0].closest('.cm-deletedText, .cm-deletedChunk')).toBeNull();
        });

        it('should keep the marks of removed words when the editor draws itself anew', () => {
            create('unified');
            surface.paint([mark('remark-1', quote(OLDER_ID, 'старой'))], pressed);

            surface.paint(
                [mark('remark-1', quote(OLDER_ID, 'старой')), mark('remark-2', quote(NEWER_ID, 'построен'))],
                pressed,
            );

            expect(marked('remark-1')).toBe('старой');
            expect(marked('remark-2')).toBe('построен');
            expect(spectator.queryAll('[data-testid="remark-badge"]')).toHaveLength(2);
        });

        // A selection that runs through them is lost with the elements it stands in.
        it('should leave the marks of removed words alone while nothing about them changes', () => {
            create('unified');
            surface.paint([mark('remark-1', quote(OLDER_ID, 'старой'))], pressed);
            const [before] = marksOf('remark-1');

            spectator.component.panes()?.newer.dispatch({ selection: { anchor: 3 } });

            expect(marksOf('remark-1')[0]).toBe(before);
        });

        it('should frame the words looked at, of either text', () => {
            create('unified');
            surface.paint(
                [mark('remark-1', quote(OLDER_ID, 'старой')), mark('remark-2', quote(NEWER_ID, 'построен'))],
                pressed,
            );

            surface.frame('remark-1');
            expect(marksOf('remark-1')[0]).toHaveClass('remark-mark--focused');
            surface.frame('remark-2');
            expect(marksOf('remark-1')[0]).not.toHaveClass('remark-mark--focused');
            expect(marksOf('remark-2')[0]).toHaveClass('remark-mark--focused');
            surface.frame(undefined);
            expect(spectator.query('.remark-mark--focused')).toBeNull();
        });

        it('should unfold the lines that did not change to bring up words in them', () => {
            const scrollIntoView = jest.spyOn(EditorView, 'scrollIntoView');
            create('unified');
            const words = quote(NEWER_ID, 'номер 6');
            surface.paint([mark('remark-1', words)], pressed);
            expect(spectator.query('.cm-collapsedLines')).toBeTruthy();

            surface.show('remark-1');

            expect(spectator.query('.cm-collapsedLines')).toBeNull();
            expect(marked('remark-1')).toBe('номер 6');
            expect(scrollIntoView).toHaveBeenCalledWith(words.place?.from, { y: 'center' });
        });

        it('should bring up removed words by what they are drawn in', () => {
            create('unified');
            surface.paint([mark('remark-1', quote(OLDER_ID, 'старой'))], pressed);

            surface.show('remark-1');

            expect(marksOf('remark-1')[0].scrollIntoView).toHaveBeenCalledTimes(1);
            expect(spectator.query('.cm-collapsedLines')).toBeTruthy();
        });

        it('should read words of the newer text, without those that were removed among them', () => {
            create('unified');

            expect(read('построен', 'году')).toEqual(quote(NEWER_ID, 'построен в 1852 году'));
        });

        it('should read a removed word within its line, and with a mark on it', () => {
            create('unified');
            expect(read('старой')).toEqual(quote(OLDER_ID, 'старой'));

            surface.paint([mark('remark-1', quote(OLDER_ID, 'старой'))], pressed);
            expect(read('тар')).toEqual(quote(OLDER_ID, 'тар'));
        });

        it('should read words of an old line, over its end too', () => {
            create('unified');

            expect(read('Лишняя')).toEqual(quote(OLDER_ID, 'Лишняя'));
            expect(read('Лишняя', 'С', spectator.queryAll('.cm-deletedChunk').at(-1))).toEqual({
                text: 'Лишняя строка С',
                place: quote(OLDER_ID, 'Лишняя строка\nС').place,
            });
        });

        it('should tell equal removed words apart by where they stand', () => {
            const older = 'раз два старое три\nчетыре пять старое шесть';
            create('unified', older, 'раз два три\nчетыре пять шесть');
            const place = {
                versionId: OLDER_ID,
                from: older.lastIndexOf('старое'),
                to: older.lastIndexOf('старое') + 6,
            };

            surface.paint([mark('remark-1', { text: 'старое', place })], pressed);

            expect(marked('remark-1')).toBe('старое');
            expect(marksOf('remark-1')[0].closest('.cm-line')?.textContent).toContain('четыре');
        });

        it('should read the end of a deletion so long that the editor leaves its middle out', () => {
            const removed = Array.from({ length: 2500 }, (_, index) => `Удалённая строка ${index}`);
            const older = ['Начало', ...removed, 'Конец'].join('\n');
            create('unified', older, 'Начало\nКонец');

            expect(read('Удалённая строка 2499')).toEqual(quote(OLDER_ID, 'Удалённая строка 2499', older));
            expect(read('Удалённая строка 7')).toEqual(quote(OLDER_ID, 'Удалённая строка 7', older));
        });

        it('should mark words on both sides of the old lines as well as those in them', () => {
            const older = 'Общее начало\nОбщий префикс удаленный хвост\nУдалённая строка\nОбщее окончание';
            create('unified', older, 'Общее начало\nОбщий префикс\nОбщее окончание');

            surface.paint([mark('remark-1', quote(OLDER_ID, older, older))], pressed);

            expect(marked('remark-1')).toBe(older.replaceAll('\n', ''));
            expect(spectator.queryAll('[data-testid="remark-badge"]')).toHaveLength(1);
        });

        it('should unfold the lines that removed words share a quote with', () => {
            create('unified');
            surface.paint([mark('remark-1', quote(OLDER_ID, 'номер 6\n' + OLDER.split('номер 6\n')[1]))], pressed);

            surface.show('remark-1');

            expect(spectator.query('.cm-collapsedLines')).toBeNull();
        });

        it('should not read what is beside the text', () => {
            create('unified');
            const range = document.createRange();
            range.selectNodeContents(document.body);

            expect(surface.read(getSelection()!, range)).toBeUndefined();
        });

        it('should leave the text as it was', () => {
            create('unified');
            const before = spectator.query('.cm-content')?.textContent;
            surface.paint(
                [mark('remark-1', quote(OLDER_ID, 'старой')), mark('remark-2', quote(NEWER_ID, 'построен'))],
                pressed,
            );

            surface.clear();

            expect(spectator.query('[data-testid="remark-mark"]')).toBeNull();
            expect(spectator.query('[data-testid="remark-badge"]')).toBeNull();
            expect(spectator.query('.cm-content')?.textContent).toBe(before);
        });
    });

    describe('side by side', () => {
        it('should mark the words of each text in its own column', () => {
            create('side-by-side');

            surface.paint(
                [mark('remark-1', quote(OLDER_ID, 'старой')), mark('remark-2', quote(NEWER_ID, 'построен'))],
                pressed,
            );

            const [left, right] = panes();
            expect([marked('remark-1', left), marked('remark-2', left)]).toEqual(['старой', '']);
            expect([marked('remark-1', right), marked('remark-2', right)]).toEqual(['', 'построен']);
        });

        it('should read the left column as the older text, and what did not change there as the newer', () => {
            create('side-by-side');
            const [left, right] = panes();

            expect(read('старой', 'реки', left)).toEqual(quote(OLDER_ID, 'старой реки'));
            expect(read('построен', 'построен', left)).toEqual(quote(NEWER_ID, 'построен'));
            expect(read('построен', 'построен', right)).toEqual(quote(NEWER_ID, 'построен'));
        });

        it('should unfold the lines a quote of the older text begins in', () => {
            create('side-by-side');
            surface.paint([mark('remark-1', quote(OLDER_ID, 'номер 6\n' + OLDER.split('номер 6\n')[1]))], pressed);

            surface.show('remark-1');

            expect(spectator.queryAll('.cm-collapsedLines')).toHaveLength(0);
        });

        it('should unfold both columns, or their lines would part', () => {
            create('side-by-side');
            surface.paint([mark('remark-1', quote(NEWER_ID, 'номер 6'))], pressed);
            expect(spectator.queryAll('.cm-collapsedLines')).toHaveLength(2);

            surface.show('remark-1');

            expect(spectator.queryAll('.cm-collapsedLines')).toHaveLength(0);
        });
    });
});
