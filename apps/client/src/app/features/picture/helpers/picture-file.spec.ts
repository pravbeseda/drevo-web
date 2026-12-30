import { pictureFileError } from './picture-file';

const MAX_SIZE_BYTES = 500 * 1024;

function createFile(type: string, size: number): File {
    return new File([new ArrayBuffer(size)], 'photo', { type });
}

describe('pictureFileError', () => {
    it('should accept a JPEG up to the limit', () => {
        expect(pictureFileError(createFile('image/jpeg', MAX_SIZE_BYTES))).toBeUndefined();
    });

    it('should refuse a JPEG over the limit', () => {
        expect(pictureFileError(createFile('image/jpeg', MAX_SIZE_BYTES + 1))).toBe(
            'Максимальный размер файла — 500 КБ',
        );
    });

    it.each(['image/png', ''])('should refuse a file of type "%s"', type => {
        expect(pictureFileError(createFile(type, 1))).toBe('Допустимый формат — только JPEG');
    });
});
