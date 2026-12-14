import { USER_RANK_LABELS } from './user-profile';

describe('USER_RANK_LABELS', () => {
    it('names every rank v1 knows, as the old profile did', () => {
        expect(USER_RANK_LABELS).toEqual({
            guest: 'гость',
            non_act: 'неактивированный',
            readonly: 'только чтение',
            user: 'пользователь',
            moder: 'модератор',
            admin: 'администратор',
        });
    });
});
