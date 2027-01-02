import { RemarkApiService } from './remark-api.service';
import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ACCOUNT_RESTRICTED_PROBLEM, readApiErrorBody, readApiRefusal } from '@drevo-web/core';
import {
    NewRemark,
    PageKind,
    parseDate,
    Remark,
    RemarkDto,
    RemarkList,
    RemarkListDto,
    RemarkOutcome,
} from '@drevo-web/shared';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

const NOT_FOUND_STATUS = 404;
const NOT_ALLOWED_PROBLEM = 'https://drevo-info.ru/problems/edit-remark-not-allowed';
const DECIDED_PROBLEM = 'https://drevo-info.ru/problems/edit-decided';

/** What to tell the reader about a 403, by its problem type. */
const ADD_FORBIDDEN_MESSAGES: ReadonlyMap<string, string> = new Map([
    [ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен: писать замечания нельзя.'],
    [NOT_ALLOWED_PROBLEM, 'Вы не можете писать замечания к этой правке.'],
]);
const DELETE_FORBIDDEN_MESSAGES: ReadonlyMap<string, string> = new Map([
    [ACCOUNT_RESTRICTED_PROBLEM, 'Ваш аккаунт ограничен: удалять замечания нельзя.'],
    [NOT_ALLOWED_PROBLEM, 'Это замечание удалить нельзя.'],
]);
const ADD_DECIDED_MESSAGE = 'По этой правке уже принято решение. Замечание не отправлено, текст остался здесь.';
const DELETE_DECIDED_MESSAGE = 'По этой правке уже принято решение, удалить замечание нельзя.';
const GONE_MESSAGE = 'Этого замечания уже нет.';

/**
 * Domain service for the remarks reviewers leave on an edit that waits for a moderator.
 *
 * A write the API refuses with a reason is an outcome to show beside it; any other failure still
 * fails the stream.
 */
@Injectable({
    providedIn: 'root',
})
export class RemarkService {
    private readonly remarkApiService = inject(RemarkApiService);

    getList(kind: PageKind, versionId: number): Observable<RemarkList> {
        return this.remarkApiService.getList(kind, versionId).pipe(map(dto => this.mapList(dto)));
    }

    add(kind: PageKind, versionId: number, remark: NewRemark): Observable<RemarkOutcome> {
        return this.outcome(this.remarkApiService.add(kind, versionId, remark), error =>
            this.isDecided(error)
                ? { status: 'refused', reason: ADD_DECIDED_MESSAGE, isOutdated: true }
                : this.refusal(error, ADD_FORBIDDEN_MESSAGES),
        );
    }

    delete(id: number): Observable<RemarkOutcome> {
        return this.outcome(this.remarkApiService.delete(id), error => {
            if (this.isDecided(error)) {
                return { status: 'refused', reason: DELETE_DECIDED_MESSAGE, isOutdated: true };
            }
            return error instanceof HttpErrorResponse && error.status === NOT_FOUND_STATUS
                ? { status: 'refused', reason: GONE_MESSAGE, isOutdated: true }
                : this.refusal(error, DELETE_FORBIDDEN_MESSAGES);
        });
    }

    private outcome(
        written$: Observable<RemarkListDto>,
        explain: (error: unknown) => RemarkOutcome | undefined,
    ): Observable<RemarkOutcome> {
        return written$.pipe(
            map((dto): RemarkOutcome => ({ status: 'saved', list: this.mapList(dto) })),
            catchError((error: unknown) => {
                const refused = explain(error);
                return refused ? of(refused) : throwError(() => error);
            }),
        );
    }

    private refusal(error: unknown, forbiddenMessages: ReadonlyMap<string, string>): RemarkOutcome | undefined {
        const errors = readApiRefusal(error, ['text', 'quote'], forbiddenMessages);
        if (!errors) {
            return undefined;
        }
        const reason = [errors.text, errors.quote, errors.other].filter(message => message !== undefined).join(' ');
        return { status: 'refused', reason, isOutdated: false };
    }

    private isDecided(error: unknown): boolean {
        return error instanceof HttpErrorResponse && readApiErrorBody(error)?.type === DECIDED_PROBLEM;
    }

    private mapList({ edit, canAdd, remarks }: RemarkListDto): RemarkList {
        return {
            edit: {
                pageId: edit.page.id,
                authorId: edit.author?.id,
                isOpen: edit.isOpen,
                lastVersionId: edit.lastVersionId,
            },
            canAdd,
            remarks: remarks.map(dto => this.mapRemark(dto)),
        };
    }

    private mapRemark(dto: RemarkDto): Remark {
        return {
            id: dto.id,
            number: dto.number,
            author: dto.author.name ?? '',
            versionId: dto.versionId,
            text: dto.text,
            quote: dto.quote ? { text: dto.quote.text, place: dto.quote.place ?? undefined } : undefined,
            writtenAt: parseDate(dto.writtenAt),
            allowed: dto.allowed,
        };
    }
}
