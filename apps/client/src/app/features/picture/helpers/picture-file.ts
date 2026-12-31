const MAX_FILE_SIZE_BYTES = 500 * 1024;
const ALLOWED_FILE_TYPE = 'image/jpeg';

/**
 * Why the file is not sent; undefined for one that is. The browser tells the type by the file's extension,
 * so one without a type goes to the API, which looks inside.
 */
export function pictureFileError(file: File): string | undefined {
    if (file.type && file.type !== ALLOWED_FILE_TYPE) return 'Допустимый формат — только JPEG';
    if (file.size > MAX_FILE_SIZE_BYTES) return 'Максимальный размер файла — 500 КБ';
    return undefined;
}
