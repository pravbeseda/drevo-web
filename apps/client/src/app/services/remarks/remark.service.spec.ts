import { RemarkApiService } from './remark-api.service';
import { RemarkService } from './remark.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ACCOUNT_RESTRICTED_PROBLEM } from '@drevo-web/core';
import { RemarkList, RemarkListDto, RemarkOutcome } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, of, throwError } from 'rxjs';

const NOT_ALLOWED = 'https://drevo-info.ru/problems/edit-remark-not-allowed';
const DECIDED = 'https://drevo-info.ru/problems/edit-decided';
const REFUSED = 'https://drevo-info.ru/problems/edit-remark-refused';

describe('RemarkService', () => {
    let spectator: SpectatorService<RemarkService>;
    let api: jest.Mocked<RemarkApiService>;

    const createService = createServiceFactory({ service: RemarkService, mocks: [RemarkApiService] });

    const dto: RemarkListDto = {
        edit: {
            page: { id: 5, title: 'Статья' },
            author: { id: 41, name: 'Николай С.' },
            isOpen: true,
            lastVersionId: 208071,
        },
        canAdd: true,
        remarks: [
            {
                id: 17,
                number: 3,
                author: { id: 7, name: 'Ольга П.' },
                versionId: 207990,
                text: 'Нужен источник',
                quote: { text: 'сгорел весной', place: { versionId: 207990, from: 1840, to: 1853 } },
                writtenAt: '2027-01-05T20:40:11+00:00',
                allowed: ['delete'],
            },
            {
                id: 18,
                number: 4,
                author: { id: 8, name: null },
                versionId: 208071,
                text: 'Подпись под снимком',
                quote: { text: 'Портрет', place: null },
                writtenAt: '2027-01-05T20:41:00+00:00',
                allowed: [],
            },
            {
                id: 19,
                number: 5,
                author: { id: 7, name: 'Ольга П.' },
                versionId: 208071,
                text: 'Добавьте источники',
                quote: null,
                writtenAt: '2027-01-05T20:42:00+00:00',
                allowed: [],
            },
        ],
    };

    const list: RemarkList = {
        edit: { pageId: 5, authorId: 41, isOpen: true, lastVersionId: 208071 },
        canAdd: true,
        remarks: [
            {
                id: 17,
                number: 3,
                author: 'Ольга П.',
                versionId: 207990,
                text: 'Нужен источник',
                quote: { text: 'сгорел весной', place: { versionId: 207990, from: 1840, to: 1853 } },
                writtenAt: new Date('2027-01-05T20:40:11Z'),
                allowed: ['delete'],
            },
            {
                id: 18,
                number: 4,
                author: '',
                versionId: 208071,
                text: 'Подпись под снимком',
                quote: { text: 'Портрет', place: undefined },
                writtenAt: new Date('2027-01-05T20:41:00Z'),
                allowed: [],
            },
            {
                id: 19,
                number: 5,
                author: 'Ольга П.',
                versionId: 208071,
                text: 'Добавьте источники',
                quote: undefined,
                writtenAt: new Date('2027-01-05T20:42:00Z'),
                allowed: [],
            },
        ],
    };

    const failure = (status: number, type?: string, errors?: Record<string, string[]>): HttpErrorResponse =>
        new HttpErrorResponse({ status, error: type && { type, status, errors } });

    beforeEach(() => {
        spectator = createService();
        api = spectator.inject(RemarkApiService);
    });

    it('should map the list of a version', async () => {
        api.getList.mockReturnValue(of(dto));

        expect(await firstValueFrom(spectator.service.getList('news', 7))).toEqual(list);
        expect(api.getList).toHaveBeenCalledWith('news', 7);
    });

    it('should map an edit nobody knows the author of', async () => {
        api.getList.mockReturnValue(of({ ...dto, edit: { ...dto.edit, author: null } }));

        expect((await firstValueFrom(spectator.service.getList('articles', 7))).edit.authorId).toBeUndefined();
    });

    it('should answer a write with the whole list', async () => {
        api.add.mockReturnValue(of(dto));
        const remark = { text: 'Нужен источник', quote: { text: 'сгорел', place: undefined } };

        expect(await firstValueFrom(spectator.service.add('articles', 7, remark))).toEqual({ status: 'saved', list });
        expect(api.add).toHaveBeenCalledWith('articles', 7, remark);
    });

    describe('a refused write', () => {
        const refuse = (error: unknown): Promise<RemarkOutcome> => {
            api.add.mockReturnValue(throwError(() => error));
            return firstValueFrom(spectator.service.add('articles', 7, { text: 'Текст' }));
        };

        it('should carry what the rules say of each field', async () => {
            const errors = { text: ['Напишите, что поправить'], quote: ['Это место не нашлось в тексте.'] };

            expect(await refuse(failure(422, REFUSED, errors))).toEqual({
                status: 'refused',
                reason: 'Напишите, что поправить Это место не нашлось в тексте.',
                isOutdated: false,
            });
        });

        it.each([
            [NOT_ALLOWED, 'Вы не можете писать замечания к этой правке.'],
            [ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен: писать замечания нельзя.'],
        ])('should explain a 403 of type %s', async (type, reason) => {
            expect(await refuse(failure(403, type))).toEqual({ status: 'refused', reason, isOutdated: false });
        });

        it('should say that the edit is decided, and the list on the screen out of date', async () => {
            expect(await refuse(failure(409, DECIDED))).toEqual({
                status: 'refused',
                reason: 'По этой правке уже принято решение. Замечание не отправлено, текст остался здесь.',
                isOutdated: true,
            });
        });

        it.each([failure(500), failure(0), failure(404), failure(409, 'about:blank')])(
            'should leave any other failure to the caller: $status',
            async error => {
                await expect(refuse(error)).rejects.toBe(error);
            },
        );
    });

    describe('deleting', () => {
        const refuse = (error: unknown): Promise<RemarkOutcome> => {
            api.delete.mockReturnValue(throwError(() => error));
            return firstValueFrom(spectator.service.delete(17));
        };

        it('should answer with the remarks left', async () => {
            api.delete.mockReturnValue(of(dto));

            expect(await firstValueFrom(spectator.service.delete(17))).toEqual({ status: 'saved', list });
            expect(api.delete).toHaveBeenCalledWith(17);
        });

        it.each([
            [failure(403, NOT_ALLOWED), 'Это замечание удалить нельзя.', false],
            [failure(409, DECIDED), 'По этой правке уже принято решение, удалить замечание нельзя.', true],
            [failure(404), 'Этого замечания уже нет.', true],
        ])('should explain a refusal: $status', async (error, reason, isOutdated) => {
            expect(await refuse(error)).toEqual({ status: 'refused', reason, isOutdated });
        });

        it('should leave any other failure to the caller', async () => {
            const error = failure(500);

            await expect(refuse(error)).rejects.toBe(error);
        });
    });
});
