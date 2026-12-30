import { ACCOUNT_RESTRICTED_PROBLEM, readApiRefusal } from './api-refusal';
import { HttpErrorResponse } from '@angular/common/http';

const NOT_SENT = 'Не удалось отправить. Обновите страницу и попробуйте снова.';
const forbiddenMessages = new Map([[ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен.']]);

const read = (status: number, error: unknown): ReturnType<typeof readApiRefusal<'title' | 'text'>> =>
    readApiRefusal(new HttpErrorResponse({ status, error }), ['title', 'text'], forbiddenMessages);

describe('readApiRefusal', () => {
    it('should give the first message of each field, and of the first field the form does not show', () => {
        const errors = { text: ['Раз', 'Два'], file: ['Не JPEG'], articleId: ['Нет статьи'] };

        expect(read(422, { errors })).toStrictEqual({ title: undefined, text: 'Раз', other: 'Не JPEG' });
    });

    it.each([
        ['a body outside the contract', { type: 'about:blank', status: 422 }],
        ['no field explained', { errors: { text: [] } }],
        ['messages that are not a list', { errors: { text: 'Раз' } }],
        ['an answer that is no problem at all', '<html></html>'],
    ])('should still have something to say on a 422 with %s', (_case, error) => {
        expect(read(422, error)).toStrictEqual({ title: undefined, text: undefined, other: NOT_SENT });
    });

    it('should tell a 403 by its problem type', () => {
        expect(read(403, { type: ACCOUNT_RESTRICTED_PROBLEM })?.other).toBe('Ваш аккаунт ограничен.');
        expect(read(403, { type: 'about:blank' })?.other).toBe(NOT_SENT);
        expect(read(403, null)?.other).toBe(NOT_SENT);
    });

    it('should leave any other failure to the error toast', () => {
        expect(read(500, { errors: { text: ['Раз'] } })).toBeUndefined();
        expect(readApiRefusal(new Error('offline'), ['text'], forbiddenMessages)).toBeUndefined();
    });
});
