import { clearMarks, paintMark } from './page-marks';
import { readPageText } from './page-text';

const HTML =
    '<p>Он <a href="/x">сгорел весной</a> 1842 <b>года</b><sup>[1]</sup>.</p>\n<ul>\n<li>Раз</li>\n<li>Два</li>\n</ul>';

describe('the marks in the text', () => {
    let root: HTMLElement;
    const pressed = jest.fn();

    /** Marks the words as the library would place them. */
    const paint = (...words: readonly string[]): void => {
        const { text } = readPageText(root);
        const pieces = words.map(word => ({ from: text.indexOf(word), to: text.indexOf(word) + word.length }));
        paintMark(
            () => readPageText(root).chunks,
            pieces,
            { key: 'remark-17', label: '3', title: 'Замечание 3', isDraft: false },
            pressed,
        );
    };
    const marked = (): readonly string[] =>
        [...root.querySelectorAll('[data-testid="remark-mark"]')].map(mark => mark.textContent ?? '');
    const badge = (): HTMLButtonElement | null => root.querySelector('button');

    beforeEach(() => {
        pressed.mockClear();
        root = document.createElement('div');
        root.innerHTML = HTML;
    });

    it('should mark the words in every element they run through, and put one badge behind them', () => {
        paint('весной 1842 год');

        expect(marked()).toEqual(['весной', ' 1842 ', 'год']);
        expect(root.querySelectorAll('button')).toHaveLength(1);
        expect(badge()?.previousSibling).toBe(root.querySelector('b mark'));
    });

    it('should leave the text as it was, the badge without a word of its own', () => {
        const before = readPageText(root).text;

        paint('весной 1842 год');

        expect(readPageText(root).text).toBe(before);
        expect(badge()?.textContent).toBe('');
        expect(badge()?.getAttribute('data-label')).toBe('3');
        expect(badge()?.getAttribute('aria-label')).toBe('Замечание 3');
    });

    it('should put the badge outside a link, so that pressing it does not follow the link', () => {
        paint('сгорел');

        expect(root.querySelector('a mark')?.textContent).toBe('сгорел');
        expect(badge()?.closest('a')).toBeNull();
        expect(root.querySelector('a')?.nextSibling).toBe(badge());

        badge()?.click();
        expect(pressed).toHaveBeenCalledWith('remark-17');
    });

    it('should mark what stands apart in pieces, with the badge at the first', () => {
        paint('1842', 'Два');

        expect(marked()).toEqual(['1842', 'Два']);
        expect(badge()?.closest('p')).toBeTruthy();
    });

    it('should mark no blank between two blocks', () => {
        paint('Раз\nДва');

        expect(marked()).toEqual(['Раз', 'Два']);
        expect(root.querySelector('ul > mark')).toBeNull();
    });

    it('should mark words that already carry another mark', () => {
        paint('сгорел весной');
        const { text } = readPageText(root);
        const from = text.indexOf('весной');

        paintMark(
            () => readPageText(root).chunks,
            [{ from, to: from + 11 }],
            { key: 'draft-1', label: 'черновик', title: 'Черновик замечания', isDraft: true },
            pressed,
        );

        const draft = [...root.querySelectorAll('[data-testid="remark-mark"][data-key="draft-1"]')].map(
            mark => mark.textContent,
        );
        expect(draft.join('')).toBe('весной 1842');
        expect(readPageText(root).text).toBe(text);
    });

    it('should be taken off without a trace', () => {
        const before = root.innerHTML;
        paint('весной 1842 год', 'Два');

        clearMarks(root);

        expect(root.innerHTML).toBe(before);
        expect(root.querySelector('a')?.childNodes).toHaveLength(1);
    });
});
