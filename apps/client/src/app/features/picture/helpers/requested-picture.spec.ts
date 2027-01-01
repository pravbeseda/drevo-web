import { Picture, PicturePending } from '@drevo-web/shared';
import { requestedPicture } from './requested-picture';

const picture: Picture = {
    id: 42,
    title: 'Вид на Кремль',
    source: 'Открытка',
    user: 'Uploader',
    date: new Date('2025-01-05T10:00:00Z'),
    width: 800,
    height: 600,
    imageUrl: '/images/0000/000042.jpg?v=1',
    thumbnailUrl: '/images/thumbs/0000/000042.jpg?v=1',
    canEdit: false,
};

const pending: PicturePending = {
    id: 10,
    type: 'replace',
    picture,
    title: 'Собор',
    source: 'Архив музея',
    reason: undefined,
    imageUrl: '/images/pending/42_pp10.jpg',
    requester: { id: 1, name: 'Editor' },
    date: new Date('2025-03-11T10:00:00Z'),
};

describe('requestedPicture', () => {
    it('should put what the request asks for in place of what the picture has', () => {
        expect(requestedPicture(pending)).toEqual({
            ...picture,
            title: 'Собор',
            source: 'Архив музея',
            imageUrl: '/images/pending/42_pp10.jpg',
        });
    });

    it('should keep what the request leaves alone', () => {
        expect(requestedPicture({ ...pending, title: undefined, source: undefined, imageUrl: undefined })).toEqual(
            picture,
        );
    });
});
