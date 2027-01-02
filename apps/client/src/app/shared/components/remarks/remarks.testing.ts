import { Remark, RemarkList } from '@drevo-web/shared';

export function createRemark(overrides: Partial<Remark> = {}): Remark {
    return {
        id: 17,
        number: 3,
        author: 'Ольга П.',
        versionId: 700,
        text: 'Нужен источник',
        writtenAt: new Date('2027-01-05T20:40:11Z'),
        allowed: [],
        ...overrides,
    };
}

export function createRemarkList(overrides: Partial<RemarkList> = {}): RemarkList {
    return {
        edit: { pageId: 5, authorId: 41, isOpen: true, lastVersionId: 700 },
        canAdd: true,
        remarks: [],
        ...overrides,
    };
}
