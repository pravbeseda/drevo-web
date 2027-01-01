import { RemarkDto, RemarkListDto } from '@drevo-web/shared';

/** Create a RemarkDto with overrides */
export function createRemarkDto(overrides: Partial<RemarkDto> = {}, index = 1): RemarkDto {
    return {
        id: index,
        number: index,
        author: { id: 7, name: 'Ольга П.' },
        versionId: 99,
        text: `Замечание ${index}`,
        quote: null,
        writtenAt: '2027-01-05T20:40:11+00:00',
        allowed: [],
        ...overrides,
    };
}

/** Create a RemarkListDto of an edit that waits for a moderator, for a reader who may write on it */
export function createRemarkListDto(overrides: Partial<RemarkListDto> = {}): RemarkListDto {
    return {
        edit: {
            page: { id: 42, title: 'Тестовая статья' },
            author: { id: 41, name: 'Иван Петров' },
            isOpen: true,
            lastVersionId: 99,
        },
        canAdd: true,
        remarks: [],
        ...overrides,
    };
}
