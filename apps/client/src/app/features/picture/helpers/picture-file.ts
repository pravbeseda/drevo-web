const MAX_FILE_SIZE_BYTES = 500 * 1024;
const ALLOWED_FILE_TYPE = 'image/jpeg';

/** Why the API would refuse the file; undefined for one that may be sent. */
export function pictureFileError(file: File): string | undefined {
    if (file.type !== ALLOWED_FILE_TYPE) return 'Допустимый формат — только JPEG';
    if (file.size > MAX_FILE_SIZE_BYTES) return 'Максимальный размер файла — 500 КБ';
    return undefined;
}
