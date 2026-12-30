import { PicturePending } from '@drevo-web/shared';

export interface PendingText {
    readonly key: 'new-title' | 'new-source' | 'reason';
    readonly label: string;
    readonly text: string;
}

const list = new Intl.ListFormat('ru');

/** Names what a request changes. Its type cannot: it tells which fields were sent, not which differ. */
export function pendingLabel(pending: PicturePending): string {
    if (pending.type === 'delete') return 'Удаление иллюстрации';

    const parts = [
        hasNewTitle(pending) ? 'описания' : undefined,
        hasNewSource(pending) ? 'источника' : undefined,
        pending.type === 'replace' ? 'файла' : undefined,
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

function hasNewTitle({ title, picture }: PicturePending): boolean {
    // The API puts the blanks of what it is sent in order, and an old title may still carry some nobody sees.
    return title !== undefined && collapseBlanks(title) !== collapseBlanks(picture.title);
}

function hasNewSource({ source, picture }: PicturePending): boolean {
    return source !== undefined && source !== picture.source;
}

function collapseBlanks(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}
