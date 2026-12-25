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

    it('cuts a long message to what one line can show', () => {
        expect(messageExcerpt(createMessage(`<p>${'а'.repeat(500)}</p>`), document)).toHaveLength(200);
    });
});
