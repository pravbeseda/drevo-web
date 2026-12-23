import { environment } from '../../../environments/environment';
import { NEWS_SECTION_ID } from './forum-section-ids';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_FOR_STATUSES, SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import {
    ApiResponse,
    ForumCreatedTopicDto,
    ForumCreateTopicRequestDto,
    ForumMessageTopicDto,
    ForumPostedMessageDto,
    ForumReadStateDto,
    ForumReplyRequestDto,
    ForumSectionsResponseDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
    ForumUnreadCountDto,
    assertIsDefined,
} from '@drevo-web/shared';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

const UNKNOWN_SECTION_STATUS = 400;
const VALIDATION_FAILURE_STATUS = 400;
const FORBIDDEN_STATUS = 403;
const NOT_FOUND_STATUS = 404;

/**
 * Low-level API service for forum-related HTTP requests.
 *
 * The reads go to the v2 API, which answers with the DTO itself; the writes are
 * still on v1 and unwrap its `ApiResponse` envelope.
 *
 * A parameter the caller leaves out is not sent at all: the backend refuses an
 * empty value. `size` is never sent — the server's own page size decides, and
 * the response carries it.
 *
 * A post the forum's rules refuse (400) or a restricted account may not make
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
            params = params.set(part === NEWS_SECTION_ID ? 'newsId' : 'articleId', partId);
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
    createTopic(request: ForumCreateTopicRequestDto): Observable<ForumCreatedTopicDto> {
        return this.http
            .post<ApiResponse<ForumCreatedTopicDto>>(`${this.apiUrl}/api/forum/topics`, request, {
                withCredentials: true,
                context: this.writeContext(),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Reply in a topic, to one of its messages or to the topic itself.
     */
    reply(topicId: number, request: ForumReplyRequestDto): Observable<ForumPostedMessageDto> {
        return this.http
            .post<ApiResponse<ForumPostedMessageDto>>(`${this.apiUrl}/api/forum/topics/${topicId}/messages`, request, {
                withCredentials: true,
                context: this.writeContext(),
            })
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
            );
    }

    /**
     * Move the reader's read watermark of a topic up to a message. The client
     * sends it as the reader scrolls, unasked, so a failure stays away from
     * the error toast.
     */
    markRead(topicId: number, lastMessageId: number): Observable<ForumReadStateDto> {
        return this.http
            .post<ApiResponse<ForumReadStateDto>>(
                `${this.apiUrl}/api/forum/topics/${topicId}/read`,
                { lastMessageId },
                {
                    withCredentials: true,
                    context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
                },
            )
            .pipe(
                map(response => {
                    assertIsDefined(response.data, 'Response data is undefined');
                    return response.data;
                }),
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
        return new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [VALIDATION_FAILURE_STATUS, FORBIDDEN_STATUS]);
    }
}
