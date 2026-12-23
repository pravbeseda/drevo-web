import { AuthService } from '../auth/auth.service';
import { ForumApiService } from './forum-api.service';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { readApiErrorBody } from '@drevo-web/core';
import {
    ForumCreatedTopic,
    ForumMessage,
    ForumMessageDto,
    ForumMessageV1Dto,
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
    User,
    parseDate,
} from '@drevo-web/shared';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, withLatestFrom } from 'rxjs/operators';

/** The status the forum answers a post its rules refuse with. */
const REFUSED_STATUS = 400;
/**
 * The status of a post refused before the forum's rules — the toast stays
 * silent for it, so every cause gets a message under the form.
 */
const FORBIDDEN_STATUS = 403;
/** The code `requireRole` answers a `readonly` — banned — account with. */
const RESTRICTED_ACCOUNT_CODE = 'FORBIDDEN';
const RESTRICTED_ACCOUNT_MESSAGE = 'Ваш аккаунт ограничен: писать на форуме нельзя.';
/** Any other 403 — a CSRF token the interceptor's retry could not renew, say. */
const FORBIDDEN_MESSAGE = 'Не удалось отправить. Обновите страницу и попробуйте снова.';

/**
 * Domain service for the forum.
 * Maps API DTOs to frontend models.
 */
@Injectable({
    providedIn: 'root',
})
export class ForumService {
    private readonly forumApiService = inject(ForumApiService);
    private readonly authService = inject(AuthService);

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
    createTopic(topic: ForumNewTopic): Observable<ForumPostOutcome<ForumCreatedTopic>> {
        const { partId, ...request } = topic;

        return this.forumApiService.createTopic(partId === undefined ? request : { ...request, partId }).pipe(
            withLatestFrom(this.authService.user$),
            map(([dto, reader]) => this.posted({ ...this.mapPosted(dto, dto.topicId, reader), topicId: dto.topicId })),
            catchError((error: unknown) => this.refused<ForumCreatedTopic>(error)),
        );
    }

    /**
     * Reply to a message of the topic, or to the topic itself when `parentId`
     * is absent. Refusals are outcomes, as in `createTopic`.
     */
    reply(
        topicId: number,
        text: string,
        parentId: number | undefined,
    ): Observable<ForumPostOutcome<ForumPostedMessage>> {
        return this.forumApiService.reply(topicId, parentId === undefined ? { text } : { text, parentId }).pipe(
            withLatestFrom(this.authService.user$),
            map(([dto, reader]) => this.posted(this.mapPosted(dto, topicId, reader))),
            catchError((error: unknown) => this.refused<ForumPostedMessage>(error)),
        );
    }

    private posted<T>(result: T): ForumPostOutcome<T> {
        return { status: 'posted', result };
    }

    private refused<T>(error: unknown): Observable<ForumPostOutcome<T>> {
        if (!(error instanceof HttpErrorResponse)) {
            return throwError(() => error);
        }
        if (error.status === FORBIDDEN_STATUS) {
            const restricted = readApiErrorBody(error)?.errorCode === RESTRICTED_ACCOUNT_CODE;
            const other = restricted ? RESTRICTED_ACCOUNT_MESSAGE : FORBIDDEN_MESSAGE;
            return of({ status: 'rejected', errors: { title: undefined, text: undefined, other } });
        }
        if (error.status !== REFUSED_STATUS) {
            return throwError(() => error);
        }

        return of({ status: 'rejected', errors: this.mapPostErrors(error) });
    }

    /**
     * `data.errors` is keyed by the request's field names, a list of messages
     * each; a refusal without it — an unknown section, a malformed body — is
     * explained by its message alone.
     */
    private mapPostErrors(response: HttpErrorResponse): ForumPostErrors {
        const fieldErrors = this.readFieldErrors(response.error);
        const { title, text, ...others } = fieldErrors;
        const otherField = Object.values(others).find(message => message !== undefined);
        const hasFieldErrors = Object.keys(fieldErrors).length > 0;

        return { title, text, other: hasFieldErrors ? otherField : readApiErrorBody(response)?.error };
    }

    private readFieldErrors(body: unknown): Readonly<Record<string, string | undefined>> {
        const data: unknown = typeof body === 'object' && body && 'data' in body ? body.data : undefined;
        const errors: unknown = typeof data === 'object' && data && 'errors' in data ? data.errors : undefined;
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

    private mapPosted(dto: ForumPostedMessageDto, topicId: number, reader: User | undefined): ForumPostedMessage {
        return { message: this.mapPostedMessage(dto.message, topicId, reader), approved: dto.approved };
    }

    /**
     * v1 names the author by login, so the reader's id goes only to a message of
     * theirs: another tab may have changed the account while the post was on its way.
     */
    private mapPostedMessage(dto: ForumMessageV1Dto, topicId: number, reader: User | undefined): ForumMessage {
        const answersNoMessage = dto.parentId === 0 || dto.parentId === topicId;

        return {
            id: dto.id,
            parentId: answersNoMessage ? undefined : dto.parentId,
            author: { id: dto.author.login === reader?.login ? reader?.id : undefined, name: dto.author.name },
            createdAt: dto.createdAt ? parseDate(dto.createdAt) : undefined,
            html: dto.html,
        };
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
        return { unreadCount: dto.unreadCount, firstUnreadId: dto.firstUnreadId };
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
        };
    }
}
