import { readApiErrorBody } from './api-error-body';
import { HttpErrorResponse } from '@angular/common/http';

/** The RFC 9457 `type` of the 403 an account that may only read — a banned one — gets for a `/api/v2/` write. */
export const ACCOUNT_RESTRICTED_PROBLEM = 'https://drevo-info.ru/problems/account-restricted';

const FORBIDDEN_STATUS = 403;
/** The status a `/api/v2/` write is answered with when its rules refuse a field. */
const REFUSED_STATUS = 422;
/** A request the API turned down without a word for the reader: it and this version of the site disagree. */
const NOT_SENT_MESSAGE = 'Не удалось отправить. Обновите страницу и попробуйте снова.';

type FieldMessages = Readonly<Record<string, string | undefined>>;

/**
 * Why a `/api/v2/` write was refused, for its form to show: the first message of each field the form
 * has, and in `other` what no field of it answers for. Never without a message.
 *
 * Undefined for any other failure. The request keeps a 403 and a 422 away from the error toast itself.
 *
 * @param fields - The fields of the request the form shows
 * @param forbiddenMessages - What to tell the reader about a 403, by its problem type
 */
export function readApiRefusal<TField extends string>(
    error: unknown,
    fields: readonly TField[],
    forbiddenMessages: ReadonlyMap<string, string>,
): Readonly<Record<TField | 'other', string | undefined>> | undefined {
    if (!(error instanceof HttpErrorResponse)) {
        return undefined;
    }
    if (error.status === FORBIDDEN_STATUS) {
        return toRefusal(fields, {}, forbiddenMessages.get(readApiErrorBody(error)?.type ?? ''));
    }
    if (error.status === REFUSED_STATUS) {
        const messages = readFieldMessages(error.error);
        const isShown = new Set<string>(fields);
        const others = Object.entries(messages).filter(([field]) => !isShown.has(field));
        return toRefusal(fields, messages, others.map(([, message]) => message).find(Boolean));
    }
    return undefined;
}

function toRefusal<TField extends string>(
    fields: readonly TField[],
    messages: FieldMessages,
    other: string | undefined,
): Readonly<Record<TField | 'other', string | undefined>> {
    const isExplained = other !== undefined || fields.some(field => messages[field] !== undefined);

    return Object.fromEntries([
        ...fields.map(field => [field, messages[field]]),
        ['other', isExplained ? other : NOT_SENT_MESSAGE],
    ]) as Record<TField | 'other', string | undefined>;
}

/** `errors` is keyed by the request's field names, a list of messages each; a body outside the contract has none. */
function readFieldMessages(body: unknown): FieldMessages {
    const errors: unknown = typeof body === 'object' && body && 'errors' in body ? body.errors : undefined;
    if (typeof errors !== 'object' || !errors) {
        return {};
    }

    return Object.fromEntries(
        Object.entries(errors).map(([field, messages]: [string, unknown]) => [
            field,
            Array.isArray(messages) && typeof messages[0] === 'string' ? messages[0] : undefined,
        ]),
    );
}
