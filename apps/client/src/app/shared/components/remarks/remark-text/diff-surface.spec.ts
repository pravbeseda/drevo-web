import { DiffViewComponent } from '../../diff-view/diff-view.component';
import { DiffSurface } from './diff-surface';
import { TextMark } from './remark-surface';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { RemarkQuote } from '@drevo-web/shared';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const OLDER = 'Храм построен в 1850 году & освящён.\nПервая строка\nВторая строка\nТретья строка\nКонец';
const NEWER = 'Храм построен в 1852 году & освящён.\nПервая строка\nВторая строка\nТретья строка\nФинал';
const OLDER_ID = 690;
const NEWER_ID = 700;

describe('DiffSurface', () => {
    let spectator: Spectator<DiffViewComponent>;
    let surface: DiffSurface;
    const pressed = jest.fn();
    const createComponent = createComponentFactory({ component: DiffViewComponent, providers: [mockLoggerProvider()] });

    const content = (): HTMLElement => spectator.component.content()!;
    const quote = (versionId: number, words: string): RemarkQuote => {
        const from = (versionId === OLDER_ID ? OLDER : NEWER).indexOf(words);
        return { text: words, place: { versionId, from, to: from + words.length } };
    };
    const mark = (key: string, { text, place }: RemarkQuote): TextMark => ({
        key,
        label: '1',
        title: 'Замечание 1',
        isDraft: false,
        ...surface.find({ text, place })!,
    });
    const marked = (key: string): readonly string[] =>
        [...content().querySelectorAll(`[data-testid="remark-mark"][data-key="${key}"]`)].map(
            element => element.textContent ?? '',
        );
    const unfold = (): void => {
        spectator.component.unfold();
        spectator.detectChanges();
    };

    /** Selects from the first to the last of the words as they are drawn. */
    const read = (first: string, last = first): RemarkQuote | undefined => {
        const nodes: Text[] = [];
        const walker = document.createTreeWalker(content(), NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            nodes.push(walker.currentNode as Text);
        }
        const start = nodes.find(node => node.data.includes(first))!;
        const end = nodes.find(node => node.data.includes(last))!;
        const selection = getSelection()!;
        selection.setBaseAndExtent(start, start.data.indexOf(first), end, end.data.indexOf(last) + last.length);
        return surface.read(selection, selection.getRangeAt(0));
    };

    beforeEach(() => {
        jest.clearAllMocks();
        Element.prototype.scrollIntoView = jest.fn();
        spectator = createComponent({ props: { oldText: OLDER, newText: NEWER } });
        surface = new DiffSurface(spectator.component, {
            older: { versionId: OLDER_ID, text: OLDER },
            newer: { versionId: NEWER_ID, text: NEWER },
        });
    });

    it('should mark words of the newer text around what was removed, and removed words where they are drawn', () => {
        const keys = surface.paint(
            [mark('remark-1', quote(NEWER_ID, 'в 1852 году &')), mark('remark-2', quote(OLDER_ID, '1850'))],
            pressed,
        );

        expect(marked('remark-1').join('')).toBe('в 1852 году &');
        expect(marked('remark-2')).toEqual(['1850']);
        expect(content().querySelector('.diff-delete [data-testid="remark-mark"]')?.textContent).toBe('1850');
        expect(keys).toEqual(new Set(['remark-1', 'remark-2']));
    });

    it('should mark the unchanged words around a removed one as well, with one badge behind them all', () => {
        surface.paint([mark('remark-1', quote(OLDER_ID, 'в 1850 году'))], pressed);

        expect(marked('remark-1')).toEqual(['в ', '1850', ' году']);
        expect(content().querySelectorAll('[data-testid="remark-badge"]')).toHaveLength(1);
        expect(content().querySelector('[data-testid="remark-badge"]')?.previousSibling?.textContent).toBe(' году');
    });

    it('should hand over a press on a badge, and frame the words looked at', () => {
        surface.paint([mark('remark-1', quote(NEWER_ID, 'построен'))], pressed);

        content().querySelector<HTMLElement>('[data-testid="remark-badge"]')?.click();
        surface.frame('remark-1');

        expect(pressed).toHaveBeenCalledWith('remark-1');
        expect(content().querySelector('[data-testid="remark-mark"]')).toHaveClass('remark-mark--focused');
    });

    it('should bring up words that are drawn', () => {
        surface.paint([mark('remark-1', quote(NEWER_ID, 'построен'))], pressed);

        surface.show('remark-1');

        expect(content().querySelector('[data-testid="remark-mark"]')?.scrollIntoView).toHaveBeenCalledTimes(1);
        expect(spectator.component.collapsed()).toBe(true);
    });

    it('should unfold the lines that did not change to bring up words in them', () => {
        const marks = [mark('remark-1', quote(NEWER_ID, 'Вторая'))];
        expect(surface.paint(marks, pressed)).toEqual(new Set(['remark-1']));
        expect(marked('remark-1')).toEqual([]);

        surface.show('remark-1');
        spectator.detectChanges();
        surface.paint(marks, pressed);

        expect(marked('remark-1')).toEqual(['Вторая']);
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
        surface.paint(marks, pressed);
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('should unfold the rest of a quote whose beginning is drawn', () => {
        const marks = [mark('remark-1', quote(NEWER_ID, 'освящён.\nПервая строка'))];
        surface.paint(marks, pressed);
        expect(marked('remark-1')).toEqual(['освящён.']);

        surface.show('remark-1');
        spectator.detectChanges();
        surface.paint(marks, pressed);

        expect(marked('remark-1').join('')).toContain('Первая строка');
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('should unfold the rest of a quote that has nothing but marks of the markup in it', () => {
        const texts = { older: 'old\n---\n===', newer: 'new\n---\n===' };
        spectator.setInput({ oldText: texts.older, newText: texts.newer });
        spectator.detectChanges();
        surface = new DiffSurface(spectator.component, {
            older: { versionId: OLDER_ID, text: texts.older },
            newer: { versionId: NEWER_ID, text: texts.newer },
        });
        const place = { versionId: NEWER_ID, from: 0, to: texts.newer.length };
        surface.paint([mark('remark-1', { text: 'new --- ===', place })], pressed);

        surface.show('remark-1');

        expect(spectator.component.collapsed()).toBe(false);
    });

    it('should leave the lines folded for a quote in sight, though the engine does not draw a mark in it', () => {
        const unchanged = '\nПервая\nВторая\nТретья';
        const text = 'а ́кот новый';
        const texts = { older: `а ́кот старый${unchanged}`, newer: `${text}${unchanged}` };
        spectator.setInput({ oldText: texts.older, newText: texts.newer });
        spectator.detectChanges();
        surface = new DiffSurface(spectator.component, {
            older: { versionId: OLDER_ID, text: texts.older },
            newer: { versionId: NEWER_ID, text: texts.newer },
        });
        surface.paint([mark('remark-1', { text, place: { versionId: NEWER_ID, from: 0, to: text.length } })], pressed);

        surface.show('remark-1');

        expect(spectator.component.collapsed()).toBe(true);
        expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('should leave the text as it was', () => {
        const before = content().innerHTML;
        surface.paint([mark('remark-1', quote(NEWER_ID, 'в 1852 году'))], pressed);

        surface.clear();

        expect(content().innerHTML).toBe(before);
    });

    it('should read words of the newer text, without those that were removed among them', () => {
        expect(read('построен', 'году')).toEqual(quote(NEWER_ID, 'построен в 1852 году'));
    });

    it('should read words the edit removed from the older text', () => {
        expect(read('1850')).toEqual(quote(OLDER_ID, '1850'));
    });

    it('should read words in the unfolded lines, and with a mark in the text already', () => {
        unfold();
        surface.paint([mark('remark-1', quote(NEWER_ID, 'Вторая строка'))], pressed);

        expect(read('Третья')).toEqual(quote(NEWER_ID, 'Третья'));
    });

    it('should not read what is beside the text, or the note on the folded lines', () => {
        document.body.append('Меню сайта');
        const selection = getSelection()!;
        selection.selectAllChildren(document.body);
        expect(surface.read(selection, selection.getRangeAt(0))).toBeUndefined();

        expect(read('Строк без изменений')).toBeUndefined();
    });

    it('should keep the words without a place when it cannot tell where the pieces stand', () => {
        jest.spyOn(spectator.component, 'isPlaced').mockReturnValue(false);

        expect(surface.find(quote(NEWER_ID, 'построен'))).toBeUndefined();
        jest.spyOn(Selection.prototype, 'toString').mockReturnValue('построен  в');
        expect(read('построен')).toEqual({ text: 'построен в' });
    });
});
