import { htmlToLines } from './html-to-text';

describe('htmlToLines', () => {
    it('keeps the text of inline markup and drops the tags', () => {
        expect(htmlToLines('<p>См. <a href="/articles/1">статью</a> о <b>лавре</b></p>', document)).toBe(
            'См. статью о лавре',
        );
    });

    it('decodes entities', () => {
        expect(htmlToLines('<p>&laquo;Житие&raquo;&nbsp;&mdash; источник</p>', document)).toBe('«Житие» — источник');
    });

    it('puts each block on a line of its own', () => {
        expect(
            htmlToLines('<p>Согласен.</p><blockquote>Цитата</blockquote><ul><li>один</li><li>два</li></ul>', document),
        ).toBe('Согласен.\nЦитата\nодин\nдва');
    });

    it('breaks the line where the markup does', () => {
        expect(htmlToLines('первая<br>вторая', document)).toBe('первая\nвторая');
    });

    it('keeps the whitespace the markup was formatted with inside the line', () => {
        expect(htmlToLines('<p>\n    Текст\n    сообщения\n</p>\n<p>Ещё</p>', document)).toBe('Текст сообщения\nЕщё');
    });

    it('leads a quoted line with a `> ` per level of quote around it', () => {
        expect(
            htmlToLines(
                '<blockquote class="quote"><blockquote class="quote">первая</blockquote>вторая</blockquote>\n<p>ответ</p>',
                document,
            ),
        ).toBe('> > первая\n> вторая\nответ');
    });

    it('keeps the lines of a quote apart, as the quote shows them', () => {
        expect(htmlToLines('<blockquote class="quote">первая\nвторая</blockquote>', document)).toBe(
            '> первая\n> вторая',
        );
    });
});
