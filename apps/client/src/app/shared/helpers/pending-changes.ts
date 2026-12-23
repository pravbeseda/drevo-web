import { PicturePending } from '@drevo-web/shared';

export interface PendingText {
    readonly key: 'new-title' | 'new-source' | 'reason';
    readonly label: string;
    readonly text: string;
}

const list = new Intl.ListFormat('ru');

/** Names what a request changes. Its type cannot: it tells which fields were sent, not which differ. */
export function pendingLabel(pending: PicturePending): string {
    if (pending.pendingType === 'delete') return 'Удаление иллюстрации';

    const parts = [
        hasNewTitle(pending) ? 'описания' : undefined,
        hasNewSource(pending) ? 'источника' : undefined,
        pending.pendingType === 'edit_title' ? undefined : 'файла',
    ].filter(part => part !== undefined);

    if (parts.length === 1 && parts[0] === 'файла') return 'Замена файла';
    return `Изменение ${list.format(parts.length > 0 ? parts : ['описания'])}`;
}

/** The texts a moderator decides on: the ones that differ from the picture's, and the reason. */
export function pendingTexts(pending: PicturePending): readonly PendingText[] {
    const { title, source, reason } = pending;
    const texts: PendingText[] = [];
    if (title && hasNewTitle(pending)) texts.push({ key: 'new-title', label: 'Описание', text: title });
    if (source && hasNewSource(pending)) texts.push({ key: 'new-source', label: 'Источник', text: source });
    if (reason) texts.push({ key: 'reason', label: 'Причина', text: reason });
    return texts;
}

function hasNewTitle({ pendingType, title, currentTitle }: PicturePending): boolean {
    if (title === undefined || (pendingType !== 'edit_title' && pendingType !== 'edit_both')) return false;
    // The API trims what it is sent, and an old title may still carry blanks nobody sees on the page.
    return collapseBlanks(title) !== collapseBlanks(currentTitle ?? '');
}

function hasNewSource({ source, currentSource }: PicturePending): boolean {
    // A multipart form sends a line break as two characters.
    return source !== undefined && source.replaceAll('\r\n', '\n') !== currentSource?.replaceAll('\r\n', '\n');
}

function collapseBlanks(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}
