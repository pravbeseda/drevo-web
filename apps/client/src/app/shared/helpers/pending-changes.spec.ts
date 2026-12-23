import { pendingLabel, pendingTexts } from './pending-changes';
import { PicturePending } from '@drevo-web/shared';

const createPending = (overrides: Partial<PicturePending> = {}): PicturePending => ({
    id: 1,
    pictureId: 42,
    pendingType: 'edit_title',
    title: 'Вид на Кремль',
    source: 'Открытка 1912 года',
    reason: undefined,
    width: undefined,
    height: undefined,
    user: 'Editor',
    date: new Date('2026-12-01'),
    currentTitle: 'Вид на Кремль',
    currentSource: 'Открытка 1912 года',
    currentThumbnailUrl: undefined,
    currentWidth: undefined,
    currentHeight: undefined,
    pendingImageUrl: undefined,
    isPictureDeleted: false,
    ...overrides,
});

const title = 'Собор';
const source = 'Архив музея';

describe('pendingLabel', () => {
    it.each<[string, Partial<PicturePending>]>([
        ['Изменение описания', { title }],
        ['Изменение источника', { source }],
        ['Изменение описания и источника', { title, source }],
        ['Замена файла', { pendingType: 'edit_file' }],
        // The client always sends the title along with a file, so the type alone says nothing about it.
        ['Замена файла', { pendingType: 'edit_both' }],
        ['Изменение описания и файла', { pendingType: 'edit_both', title }],
        ['Изменение источника и файла', { pendingType: 'edit_both', source }],
        ['Изменение описания, источника и файла', { pendingType: 'edit_both', title, source }],
        ['Удаление иллюстрации', { pendingType: 'delete', title: undefined, source: undefined }],
    ])('should be "%s" for %j', (label, overrides) => {
        expect(pendingLabel(createPending(overrides))).toBe(label);
    });

    it('should ignore blanks that the API has trimmed off an old title', () => {
        expect(
            pendingLabel(createPending({ currentTitle: ' Вид\r\nна Кремль ', title: 'Вид\nна Кремль', source })),
        ).toBe('Изменение источника');
    });

    it('should notice a source that changes only its line breaks', () => {
        const pending = createPending({ currentSource: 'Архив музея Фонд 7', source: 'Архив музея\nФонд 7' });

        expect(pendingLabel(pending)).toBe('Изменение источника');
        expect(pendingTexts(pending)).toEqual([{ key: 'new-source', label: 'Источник', text: 'Архив музея\nФонд 7' }]);
    });

    it('should not take the line breaks of a multipart form for a new source', () => {
        const pending = createPending({
            title,
            currentSource: 'Архив музея\nФонд 7',
            source: 'Архив музея\r\nФонд 7',
        });

        expect(pendingLabel(pending)).toBe('Изменение описания');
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
