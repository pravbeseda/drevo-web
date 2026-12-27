import { forumTextExcerpt } from './forum-text-excerpt';

describe('forumTextExcerpt', () => {
    it('reads the text as one line', () => {
        expect(forumTextExcerpt('Первая строка\n\n  Вторая  ')).toBe('Первая строка Вторая');
    });

    it('leaves out the quoted lines, which are someone else’s words', () => {
        expect(forumTextExcerpt('> Иван писал\n> > раньше\n\nМой ответ')).toBe('Мой ответ');
    });

    it('names a text that holds only a quote', () => {
        expect(forumTextExcerpt('> Иван писал\n\n')).toBe('цитата');
    });

    it('cuts a long text to what one line can show', () => {
        expect(forumTextExcerpt('а'.repeat(500))).toHaveLength(200);
    });
});
