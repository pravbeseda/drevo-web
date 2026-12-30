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

    it('should refuse a file of another format', () => {
        expect(pictureFileError(createFile('image/png', 1))).toBe('Допустимый формат — только JPEG');
    });

    it('should leave a file the browser cannot tell the format of to the server, within the limit', () => {
        expect(pictureFileError(createFile('', MAX_SIZE_BYTES))).toBeUndefined();
        expect(pictureFileError(createFile('', MAX_SIZE_BYTES + 1))).toBe('Максимальный размер файла — 500 КБ');
    });
});
