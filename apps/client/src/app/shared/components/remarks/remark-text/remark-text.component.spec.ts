import { PageSurface } from './page-surface';
import { TextMark } from './remark-surface';
import { RemarkTextComponent } from './remark-text.component';
import { RemarkQuote } from '@drevo-web/shared';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const MARKUP = 'Он ((Пожар=сгорел весной)) 1842 *года*[[Летопись, с. 14]].\n\nКаменный храм.';
const HTML =
    '<p>Он <a href="/x">сгорел весной</a> 1842 <b>года</b><sup><a class="link-note">[1]</a></sup>.</p>' +
    '<p>Каменный храм.</p><figure class="pic"><figcaption>Портрет</figcaption></figure>' +
    '<div class="footnotes"><p>[1] Летопись, с. 14</p></div>';
const SETTLED_MS = 250;

describe('RemarkTextComponent', () => {
    let spectator: Spectator<RemarkTextComponent>;
    let text: HTMLElement;
    const chosen = jest.fn<undefined, [RemarkQuote | undefined]>();
    const pressed = jest.fn();

    const createComponent = createComponentFactory(RemarkTextComponent);

    const mark = (words: string, overrides: Partial<TextMark> = {}): TextMark => {
        const from = MARKUP.indexOf(words);
        return {
            key: 'remark-17',
            label: '3',
            title: 'Замечание 3',
            isDraft: false,
            from,
            to: from + words.length,
            order: from,
            ...overrides,
        };
    };
    const create = (marks: readonly TextMark[] = []): void => {
        spectator = createComponent({ props: { surface: new PageSurface(text, MARKUP, 700), marks, canChoose: true } });
        spectator.output('chosen').subscribe(chosen);
        spectator.output('badgePressed').subscribe(pressed);
    };
    const marked = (key = 'remark-17'): string =>
        [...text.querySelectorAll(`[data-testid="remark-mark"][data-key="${key}"]`)]
            .map(element => element.textContent)
            .join('');

    /** Selects from the first to the last of the words, as a reader does, and waits until they have settled. */
    const select = (first: string, last = first): void => {
        const nodes = [...iterateText(text)];
        const start = nodes.find(node => node.data.includes(first))!;
        const end = nodes.find(node => node.data.includes(last))!;
        getSelection()?.setBaseAndExtent(start, start.data.indexOf(first), end, end.data.indexOf(last) + last.length);
        document.dispatchEvent(new Event('selectionchange'));
        jest.advanceTimersByTime(SETTLED_MS);
    };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        Element.prototype.scrollIntoView = jest.fn();
        text = document.createElement('div');
        text.innerHTML = HTML;
        document.body.replaceChildren(text);
    });

    afterEach(() => {
        jest.restoreAllMocks();
        getSelection()?.removeAllRanges();
        jest.useRealTimers();
    });

    it('should mark the words a place in the markup is shown as', () => {
        create([mark('сгорел весной')]);

        expect(marked()).toBe('сгорел весной');
        expect(spectator.component.markedKeys()).toEqual(new Set(['remark-17']));
    });

    it('should paint anew when the marks change, and leave nothing behind when it goes', () => {
        create([mark('сгорел весной')]);

        spectator.setInput('marks', [mark('Каменный', { key: 'draft-1', isDraft: true })]);
        expect(marked()).toBe('');
        expect(marked('draft-1')).toBe('Каменный');

        spectator.fixture.destroy();
        expect(text.innerHTML).toBe(HTML);
    });

    it('should know of a mark that stands in no text on the page', () => {
        create([mark('Он', { from: MARKUP.length, to: MARKUP.length + 3 })]);

        expect(spectator.component.markedKeys()).toEqual(new Set());
    });

    it('should bring the words up, and frame them while they are the ones looked at', () => {
        create([mark('сгорел весной')]);
        const words = text.querySelector('[data-testid="remark-mark"]');

        spectator.component.show('remark-17');
        expect(words?.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });

        spectator.setInput('focusedKey', 'remark-17');
        expect(words).toHaveClass('remark-mark--focused');
        spectator.setInput('focusedKey', undefined);
        expect(words).not.toHaveClass('remark-mark--focused');
    });

    it('should hand over a press on a badge', () => {
        create([mark('сгорел весной')]);

        text.querySelector<HTMLElement>('[data-testid="remark-badge"]')?.click();

        expect(pressed).toHaveBeenCalledWith('remark-17');
    });

    describe('choosing words', () => {
        const quote = (): RemarkQuote | undefined => chosen.mock.lastCall?.[0];

        it('should give the words as they are read, and their place in the markup', () => {
            create();

            select('весной', 'года');

            expect(quote()?.text).toBe('весной 1842 года');
            const { from, to } = quote()!.place!;
            expect(MARKUP.slice(from, to)).toBe('весной)) 1842 *года');
        });

        it('should find them with a mark in the text already', () => {
            create([mark('сгорел весной')]);

            select('весной', '1842');

            const { from, to } = quote()!.place!;
            expect(MARKUP.slice(from, to)).toBe('весной)) 1842');
        });

        it('should take the words from the browser, which knows what is shown, in one line', () => {
            create();
            jest.spyOn(Selection.prototype, 'toString').mockReturnValue(' года[1].\n\nКаменный ');

            select('года', 'Каменный');

            expect(quote()?.text).toBe('года[1]. Каменный');
            const { from, to } = quote()!.place!;
            expect(MARKUP.slice(from, to)).toBe('года*[[Летопись, с. 14]].\n\nКаменный');
        });

        it('should give words that stand in no markup without a place', () => {
            create();

            select('Портрет');

            expect(quote()).toEqual({ text: 'Портрет', place: undefined });
        });

        it('should say when the words are let go', () => {
            create();
            select('весной');

            getSelection()?.removeAllRanges();
            document.dispatchEvent(new Event('selectionchange'));
            jest.advanceTimersByTime(SETTLED_MS);

            expect(chosen).toHaveBeenLastCalledWith(undefined);
        });

        it('should leave a selection that runs out of the text alone', () => {
            create();
            document.body.append('Меню сайта');

            getSelection()?.selectAllChildren(document.body);
            document.dispatchEvent(new Event('selectionchange'));
            jest.advanceTimersByTime(SETTLED_MS);

            expect(chosen).toHaveBeenLastCalledWith(undefined);
        });

        it('should leave several pieces selected at once alone, as they have no one place', () => {
            create();
            jest.spyOn(Selection.prototype, 'rangeCount', 'get').mockReturnValue(2);

            select('весной');

            expect(chosen).toHaveBeenLastCalledWith(undefined);
        });

        it('should not listen where the reader may not write', () => {
            create();
            spectator.setInput('canChoose', false);

            select('весной');

            expect(chosen).not.toHaveBeenCalled();
        });

        it('should cut words longer than the API takes, and not their place', () => {
            const long = 'слово '.repeat(500).trim();
            text.innerHTML = `<p>${long}</p>`;
            spectator = createComponent({
                props: { surface: new PageSurface(text, long, 700), marks: [], canChoose: true },
            });
            spectator.output('chosen').subscribe(chosen);

            getSelection()?.selectAllChildren(text);
            document.dispatchEvent(new Event('selectionchange'));
            jest.advanceTimersByTime(SETTLED_MS);

            expect(quote()?.text.length).toBe(2000);
            expect(quote()?.text.endsWith('…')).toBe(true);
            expect(quote()?.place).toEqual({ versionId: 700, from: 0, to: long.length });
        });
    });
});

function* iterateText(root: Node): Generator<Text> {
    for (const node of root.childNodes) {
        if (node instanceof Text) {
            yield node;
        } else {
            yield* iterateText(node);
        }
    }
}
