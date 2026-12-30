import { pendingLabel, pendingTexts } from './pending-changes';
import { Picture, PicturePending } from '@drevo-web/shared';

const picture: Picture = {
    id: 42,
    title: 'Вид на Кремль',
    source: 'Открытка 1912 года',
    user: 'Uploader',
    date: new Date('2026-11-01'),
    width: 800,
    height: 600,
    imageUrl: '/images/000/000042.jpg?v=1',
    thumbnailUrl: '/images/thumbs/000/000042.jpg?v=1',
    canEdit: false,
};

const createPending = (overrides: Partial<PicturePending> = {}): PicturePending => ({
    id: 1,
    type: 'edit',
    picture,
    title: 'Вид на Кремль',
    source: 'Открытка 1912 года',
    reason: undefined,
    imageUrl: undefined,
    requester: { id: 5, name: 'Editor' },
    date: new Date('2026-12-01'),
    ...overrides,
});

const title = 'Собор';
const source = 'Архив музея';

describe('pendingLabel', () => {
    it.each<[string, Partial<PicturePending>]>([
        ['Изменение описания', { title }],
        ['Изменение источника', { source }],
        ['Изменение описания и источника', { title, source }],
        // The texts always come along with a file, so the type alone says nothing about them.
        ['Замена файла', { type: 'replace' }],
        ['Изменение описания и файла', { type: 'replace', title }],
        ['Изменение источника и файла', { type: 'replace', source }],
        ['Изменение описания, источника и файла', { type: 'replace', title, source }],
        ['Удаление иллюстрации', { type: 'delete', title: undefined, source: undefined }],
    ])('should be "%s" for %j', (label, overrides) => {
        expect(pendingLabel(createPending(overrides))).toBe(label);
    });

    it('should ignore blanks that the API has trimmed off an old title', () => {
        expect(
            pendingLabel(
                createPending({
                    picture: { ...picture, title: ' Вид\r\nна Кремль ' },
                    title: 'Вид\nна Кремль',
                    source,
                }),
            ),
        ).toBe('Изменение источника');
    });

    it('should notice a source that changes only its line breaks', () => {
        const pending = createPending({
            picture: { ...picture, source: 'Архив музея Фонд 7' },
            source: 'Архив музея\nФонд 7',
        });

        expect(pendingLabel(pending)).toBe('Изменение источника');
        expect(pendingTexts(pending)).toEqual([{ key: 'new-source', label: 'Источник', text: 'Архив музея\nФонд 7' }]);
    });

    it('should fall back to the title when the request changes nothing any more', () => {
        expect(pendingLabel(createPending())).toBe('Изменение описания');
    });
});

describe('pendingTexts', () => {
    it('should list the changed texts and the reason', () => {
        expect(pendingTexts(createPending({ title, source, reason: 'Нашёлся оригинал' }))).toEqual([
            { key: 'new-title', label: 'Описание', text: 'Собор' },
            { key: 'new-source', label: 'Источник', text: 'Архив музея' },
            { key: 'reason', label: 'Причина', text: 'Нашёлся оригинал' },
        ]);
    });

    it('should leave out what stays the same', () => {
        expect(pendingTexts(createPending())).toEqual([]);
    });

    it('should not claim a new source for a request filed without one', () => {
        expect(pendingTexts(createPending({ title, source: undefined }))).toEqual([
            { key: 'new-title', label: 'Описание', text: 'Собор' },
        ]);
    });
});
