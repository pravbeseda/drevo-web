import { environment } from '../../../environments/environment';
import { pageIdField } from './forum-section-ids';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CUSTOM_ERROR_MESSAGE, SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ForumCreateTopicRequestDto,
    ForumEditMessageRequestDto,
    ForumMessageSourceDto,
    ForumMessageTopicDto,
    ForumPostedMessageDto,
    ForumReadStateDto,
    ForumReplyRequestDto,
    ForumSectionsResponseDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
    ForumUnreadCountDto,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';

const UNKNOWN_SECTION_STATUS = 400;
const REFUSED_STATUS = 422;
const FORBIDDEN_STATUS = 403;
const NOT_FOUND_STATUS = 404;

/**
 * Low-level API service for forum-related HTTP requests.
 *
 * A parameter the caller leaves out is not sent at all: the backend refuses an
 * empty value. `size` is never sent — the server's own page size decides, and
 * the response carries it.
 *
 * A post the forum's rules refuse (422) or a restricted account may not make
 * (403) is explained under the form, so the writes keep both statuses away
 * from the error toast.
 *
 * @internal Use ForumService instead
 */
@Injectable({
    providedIn: 'root',
})
export class ForumApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /**
     * Get the forum sections.
     */
    getSections(): Observable<ForumSectionsResponseDto> {
        return this.http.get<ForumSectionsResponseDto>(`${this.apiUrl}/api/v2/forum/sections`, {
            withCredentials: true,
        });
    }

    /**
     * Get a page of topics, pinned first. An unknown section is a stale link
     * the caller answers itself, so its 400 stays away from the error toast.
     *
     * @param part - Section text id; omitted means every section
     * @param partId - Id of the article the topics are about, or of the news item in the news section; omitted means
     * every one
     * @param page - Page number (1-based); omitted means the first
     */
    getTopics(part?: string, partId?: number, page?: number): Observable<ForumTopicListResponseDto> {
        let params = new HttpParams();
        if (part) {
            params = params.set('section', part);
        }
        if (partId) {
            params = params.set(pageIdField(part), partId);
        }
        if (page) {
            params = params.set('page', page);
        }

        return this.http.get<ForumTopicListResponseDto>(`${this.apiUrl}/api/v2/forum/topics`, {
            params,
            withCredentials: true,
            context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [UNKNOWN_SECTION_STATUS]),
        });
    }

    /**
     * Get a topic and a page of its messages.
     *
     * @param id - Topic id
     * @param page - Page number (1-based); omitted means the last
     * @param anchor - Message id to land on; overrides `page` on the server
     */
    getTopic(id: number, page?: number, anchor?: number, context?: HttpContext): Observable<ForumTopicPageDto> {
        let params = new HttpParams();
        if (page) {
            params = params.set('page', page);
        }
        if (anchor) {
            params = params.set('anchor', anchor);
        }

        return this.http.get<ForumTopicPageDto>(`${this.apiUrl}/api/v2/forum/topics/${id}`, {
            params,
            withCredentials: true,
            context,
        });
    }

    /**
     * Get the topic a message belongs to. A message that is gone is a stale
     * link the caller answers itself, so a 404 stays away from the error toast.
     */
    getMessageTopic(id: number): Observable<ForumMessageTopicDto> {
        return this.http.get<ForumMessageTopicDto>(`${this.apiUrl}/api/v2/forum/messages/${id}`, {
            withCredentials: true,
            context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [NOT_FOUND_STATUS]),
        });
    }

    /**
     * Start a topic with its first message.
     */
    createTopic(request: ForumCreateTopicRequestDto): Observable<ForumPostedMessageDto> {
        return this.http.post<ForumPostedMessageDto>(`${this.apiUrl}/api/v2/forum/topics`, request, {
            withCredentials: true,
            context: this.writeContext(),
        });
    }

    /**
     * Reply in a topic, to one of its messages or to the topic itself.
     */
    reply(topicId: number, request: ForumReplyRequestDto): Observable<ForumPostedMessageDto> {
        return this.http.post<ForumPostedMessageDto>(
            `${this.apiUrl}/api/v2/forum/topics/${topicId}/messages`,
            request,
            { withCredentials: true, context: this.writeContext() },
        );
    }

    /**
     * Get the wiki markup of a message the reader may edit.
     */
    getMessageSource(id: number): Observable<ForumMessageSourceDto> {
        return this.http.get<ForumMessageSourceDto>(`${this.apiUrl}/api/v2/forum/messages/${id}/source`, {
            withCredentials: true,
            context: new HttpContext().set(CUSTOM_ERROR_MESSAGE, 'Не удалось открыть сообщение для редактирования.'),
        });
    }

    /**
     * Replace the text of a message.
     */
    editMessage(id: number, request: ForumEditMessageRequestDto): Observable<ForumPostedMessageDto> {
        return this.http.patch<ForumPostedMessageDto>(`${this.apiUrl}/api/v2/forum/messages/${id}`, request, {
            withCredentials: true,
            context: this.writeContext(),
        });
    }

    /**
     * Delete a message; the first one of a topic takes the topic with it. One
     * that is gone already is as good as deleted, so a 404 stays away from the
     * error toast.
     */
    deleteMessage(id: number): Observable<void> {
        return this.http.delete<void>(`${this.apiUrl}/api/v2/forum/messages/${id}`, {
            withCredentials: true,
            context: new HttpContext()
                .set(SKIP_ERROR_FOR_STATUSES, [NOT_FOUND_STATUS])
                .set(CUSTOM_ERROR_MESSAGE, 'Не удалось удалить сообщение.'),
        });
    }

    /**
     * Move the reader's read watermark of a topic up to a message. The client
     * sends it as the reader scrolls, unasked, so a failure stays away from
     * the error toast.
     */
    markRead(topicId: number, lastMessageId: number): Observable<ForumReadStateDto> {
        return this.http.put<ForumReadStateDto>(
            `${this.apiUrl}/api/v2/forum/topics/${topicId}/read`,
            { lastMessageId },
            {
                withCredentials: true,
                context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
            },
        );
    }

    /**
     * How many messages the reader has not read across the forum. A background
     * request of the sidebar, so a failure stays away from the error toast.
     */
    getUnreadCount(): Observable<ForumUnreadCountDto> {
        return this.http.get<ForumUnreadCountDto>(`${this.apiUrl}/api/v2/forum/unread-count`, {
            withCredentials: true,
            context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
        });
    }

    private writeContext(): HttpContext {
        return new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [REFUSED_STATUS, FORBIDDEN_STATUS]);
    }
}
