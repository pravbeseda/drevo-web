import { ForumApiService } from './forum-api.service';
import { pageIdField } from './forum-section-ids';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { readApiErrorBody } from '@drevo-web/core';
import {
    ForumMessage,
    ForumMessageDto,
    ForumNewTopic,
    ForumPostedMessage,
    ForumPostedMessageDto,
    ForumPostErrors,
    ForumPostOutcome,
    ForumReadState,
    ForumReadStateDto,
    ForumSection,
    ForumTopic,
    ForumTopicDto,
    ForumTopicListResponse,
    ForumTopicListResponseDto,
    ForumTopicPage,
    ForumTopicPageDto,
    parseDate,
} from '@drevo-web/shared';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** The status the forum answers a post its rules refuse with. */
const REFUSED_STATUS = 422;
/**
 * The status of a post refused before the forum's rules — the toast stays
 * silent for it, so every cause gets a message under the form.
 */
const FORBIDDEN_STATUS = 403;
const NOT_FOUND_STATUS = 404;
/** What to tell the reader about a 403, by its problem type. */
const FORBIDDEN_MESSAGES: ReadonlyMap<string | undefined, string> = new Map([
    // A `readonly` — banned — account.
    ['https://drevo-info.ru/problems/account-restricted', 'Ваш аккаунт ограничен: писать на форуме нельзя.'],
    ['https://drevo-info.ru/problems/forum-message-not-editable', 'Это сообщение больше нельзя редактировать.'],
]);
/** A request the API turned down without a word for the reader: it and this version of the site disagree. */
const NOT_SENT_MESSAGE = 'Не удалось отправить. Обновите страницу и попробуйте снова.';

/**
 * Domain service for the forum.
 * Maps API DTOs to frontend models.
 */
@Injectable({
    providedIn: 'root',
})
export class ForumService {
    private readonly forumApiService = inject(ForumApiService);

    /**
     * Get the forum sections.
     */
    getSections(): Observable<readonly ForumSection[]> {
        return this.forumApiService
            .getSections()
            .pipe(map(dto => dto.items.map(({ code, name, description }) => ({ id: code, name, description }))));
    }

    /**
     * Get a page of topics, pinned first.
     */
    getTopics(part?: string, partId?: number, page?: number): Observable<ForumTopicListResponse> {
        return this.forumApiService
            .getTopics(part, partId, page)
            .pipe(map(response => this.mapTopicListResponse(response)));
    }

    /**
     * Get a topic and a page of its messages.
     */
    getTopic(id: number, page?: number, anchor?: number, context?: HttpContext): Observable<ForumTopicPage> {
        return this.forumApiService.getTopic(id, page, anchor, context).pipe(map(dto => this.mapTopicPage(dto)));
    }

    /**
     * Get the id of the topic a message belongs to.
     */
    getMessageTopic(id: number): Observable<number> {
        return this.forumApiService.getMessageTopic(id).pipe(map(dto => dto.topicId));
    }

    /**
     * Move the reader's read watermark of a topic up to a message; answers what is left unread.
     */
    markRead(topicId: number, lastMessageId: number): Observable<ForumReadState> {
        return this.forumApiService.markRead(topicId, lastMessageId).pipe(map(dto => this.mapReadState(dto)));
    }

    /**
     * How many messages the reader has not read across the forum.
     */
    getUnreadCount(): Observable<number> {
        return this.forumApiService.getUnreadCount().pipe(map(dto => dto.unreadCount));
    }

    /**
     * Start a topic. A post the forum refuses is an outcome the form shows,
     * not a failure; anything else still fails the stream.
     */
    createTopic({ part, partId, title, text }: ForumNewTopic): Observable<ForumPostOutcome> {
        const request = { section: part, title, text };

        return this.outcome(
            this.forumApiService.createTopic(
                partId === undefined ? request : { ...request, [pageIdField(part)]: partId },
            ),
        );
    }

    /**
     * Reply to a message of the topic, or to the topic itself when `parentId`
     * is absent. Refusals are outcomes, as in `createTopic`.
     */
    reply(topicId: number, text: string, parentId: number | undefined): Observable<ForumPostOutcome> {
        return this.outcome(
            this.forumApiService.reply(topicId, parentId === undefined ? { text } : { text, parentId }),
        );
    }

    /**
     * The wiki markup of a message, its line breaks as the editor writes them:
     * the legacy form stored `\r\n`, which would make an untouched text look changed.
     */
    getMessageSource(id: number): Observable<string> {
        return this.forumApiService.getMessageSource(id).pipe(map(dto => dto.text.replace(/\r\n?/g, '\n')));
    }

    /**
     * Replace the text of a message. Refusals are outcomes, as in `createTopic`.
     */
    editMessage(id: number, text: string): Observable<ForumPostOutcome> {
        return this.outcome(this.forumApiService.editMessage(id, { text }));
    }

    /**
     * Delete a message, and with the first one of a topic the whole topic. A
     * message somebody else has deleted meanwhile counts as deleted.
     */
    deleteMessage(id: number): Observable<void> {
        return this.forumApiService
            .deleteMessage(id)
            .pipe(
                catchError((error: unknown) =>
                    error instanceof HttpErrorResponse && error.status === NOT_FOUND_STATUS
                        ? of(undefined)
                        : throwError(() => error),
                ),
            );
    }

    private outcome(posted$: Observable<ForumPostedMessageDto>): Observable<ForumPostOutcome> {
        return posted$.pipe(
            map((dto): ForumPostOutcome => ({ status: 'posted', result: this.mapPosted(dto) })),
            catchError((error: unknown) => this.refused(error)),
        );
    }

    private refused(error: unknown): Observable<ForumPostOutcome> {
        if (!(error instanceof HttpErrorResponse)) {
            return throwError(() => error);
        }
        if (error.status === FORBIDDEN_STATUS) {
            const other = FORBIDDEN_MESSAGES.get(readApiErrorBody(error)?.type) ?? NOT_SENT_MESSAGE;
            return of({ status: 'rejected', errors: { title: undefined, text: undefined, other } });
        }
        if (error.status !== REFUSED_STATUS) {
            return throwError(() => error);
        }

        return of({ status: 'rejected', errors: this.mapPostErrors(error) });
    }

    /**
     * `errors` is keyed by the request's field names, a list of messages each;
     * a refusal without it is a body outside the contract.
     */
    private mapPostErrors(response: HttpErrorResponse): ForumPostErrors {
        const { title, text, ...others } = this.readFieldErrors(response.error);
        const other = Object.values(others).find(message => message !== undefined);

        return {
            title,
            text,
            other: other ?? (title === undefined && text === undefined ? NOT_SENT_MESSAGE : undefined),
        };
    }

    private readFieldErrors(body: unknown): Readonly<Record<string, string | undefined>> {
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

    private mapPosted({ topicId, message, approved }: ForumPostedMessageDto): ForumPostedMessage {
        return { topicId, message: this.mapMessage(message), approved };
    }

    private mapTopicListResponse(response: ForumTopicListResponseDto): ForumTopicListResponse {
        return {
            items: response.items.map(item => this.mapTopic(item)),
            total: response.total,
            page: response.page,
            pageSize: response.pageSize,
            totalPages: response.totalPages,
        };
    }

    private mapTopic(dto: ForumTopicDto): ForumTopic {
        const { lastMessage } = dto;

        return {
            id: dto.id,
            title: dto.title,
            lastPostAt: lastMessage ? parseDate(lastMessage.postedAt) : undefined,
            pinned: dto.pinned,
            author: dto.author?.name ?? '',
            lastAuthor: lastMessage?.author.name ?? undefined,
            lastExcerpt: lastMessage?.excerpt || undefined,
            lastAuthorId: lastMessage?.author.id ?? undefined,
            article: dto.article ?? dto.news ?? undefined,
            section: { id: dto.section.code, name: dto.section.name },
            unreadCount: dto.unreadCount,
            firstUnreadId: dto.firstUnreadId ?? undefined,
        };
    }

    private mapReadState(dto: ForumReadStateDto): ForumReadState {
        return { unreadCount: dto.unreadCount, firstUnreadId: dto.firstUnreadId ?? undefined };
    }

    private mapTopicPage(dto: ForumTopicPageDto): ForumTopicPage {
        return {
            topic: this.mapTopic(dto.topic),
            messages: {
                items: dto.messages.items.map(item => this.mapMessage(item)),
                total: dto.messages.total,
                page: dto.messages.page,
                pageSize: dto.messages.pageSize,
                totalPages: dto.messages.totalPages,
            },
        };
    }

    private mapMessage(dto: ForumMessageDto): ForumMessage {
        return {
            id: dto.id,
            parentId: dto.parentId ?? undefined,
            author: { id: dto.author.id ?? undefined, name: dto.author.name ?? '' },
            createdAt: parseDate(dto.postedAt),
            html: dto.html,
            editable: dto.editable,
        };
    }
}
