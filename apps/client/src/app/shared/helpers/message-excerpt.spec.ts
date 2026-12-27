import { messageExcerpt } from './message-excerpt';
import { ForumMessage } from '@drevo-web/shared';

function createMessage(html: string): ForumMessage {
    return {
        id: 1,
        parentId: undefined,
        author: { id: undefined, name: 'А' },
        createdAt: new Date('2025-03-15T10:00:00Z'),
        html,
        editable: false,
    };
}

describe('messageExcerpt', () => {
    it('reads the message as one line of text', () => {
        expect(messageExcerpt(createMessage('<p>Первая</p><p>Вторая</p>'), document)).toBe('Первая Вторая');
    });

    it('leaves out what the message quotes, which is someone else’s words', () => {
        const html =
            '<blockquote class="quote"><blockquote class="quote">давнее</blockquote>цитата\nещё строка</blockquote>\n' +
            '<p>Ответ</p><blockquote class="quote">вторая цитата</blockquote><p>и ещё</p>';

        expect(messageExcerpt(createMessage(html), document)).toBe('Ответ и ещё');
    });

    it('keeps the author’s own line that opens with a `>`, which is no quote', () => {
        expect(messageExcerpt(createMessage('<p><b>&gt; 18 лет</b></p>'), document)).toBe('> 18 лет');
    });

    it('names a message that holds only a quote', () => {
        expect(messageExcerpt(createMessage('<blockquote class="quote">чужое</blockquote>'), document)).toBe('цитата');
    });

    it('says nothing of a message without text', () => {
        expect(messageExcerpt(createMessage('<div class="pic"><img src="/images/1.jpg"></div>'), document)).toBe('');
    });

    it('cuts a long message to what one line can show', () => {
        expect(messageExcerpt(createMessage(`<p>${'а'.repeat(500)}</p>`), document)).toHaveLength(200);
    });
});
