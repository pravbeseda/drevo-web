import { mockUsers } from './users';
import {
    ForumCreatedTopicDto,
    ForumLastMessageDto,
    ForumMessageDto,
    ForumMessageV1Dto,
    ForumPostedMessageDto,
    ForumSectionDto,
    ForumTopicDto,
    ForumTopicListResponseDto,
    ForumTopicPageDto,
} from '@drevo-web/shared';

const DEFAULT_PAGE_SIZE = 20;

/** A topic as both the list and the opened topic carry it. */
export function createForumTopicDto(overrides: Partial<ForumTopicDto> = {}): ForumTopicDto {
    return {
        id: 1,
        title: 'Тема 1',
        section: { code: 'common', name: 'Общий раздел' },
        article: null,
        news: null,
        author: { id: 101, name: 'Иванов И.И.' },
        createdAt: '2025-03-15T07:00:00+00:00',
        pinned: false,
        replyCount: 2,
        lastMessage: null,
        unreadCount: 0,
        firstUnreadId: null,
        ...overrides,
    };
}

export function createForumLastMessageDto(overrides: Partial<ForumLastMessageDto> = {}): ForumLastMessageDto {
    return {
        id: 1,
        author: { id: 101, name: 'Иванов И.И.' },
        postedAt: '2025-03-15T07:00:00+00:00',
        excerpt: 'Сообщение 1',
        ...overrides,
    };
}

export function createForumTopicListResponse(items: readonly ForumTopicDto[]): ForumTopicListResponseDto {
    return {
        items,
        total: items.length,
        page: 1,
        pageSize: DEFAULT_PAGE_SIZE,
        totalPages: Math.ceil(items.length / DEFAULT_PAGE_SIZE),
    };
}

/** One page of a list of `total` numbered topics, `Тема 1` first. */
export function createForumTopicListPage(
    page: number,
    total: number,
    pageSize = DEFAULT_PAGE_SIZE,
): ForumTopicListResponseDto {
    const first = (page - 1) * pageSize + 1;
    const last = Math.min(page * pageSize, total);

    return {
        items: Array.from({ length: Math.max(last - first + 1, 0) }, (_, index) =>
            createForumTopicDto({ id: first + index, title: `Тема ${first + index}` }),
        ),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
    };
}

/** The sections the backend serves; the text ids are the ones `/forum/:part` addresses. */
export const mockForumSections: readonly ForumSectionDto[] = [
    {
        code: 'common',
        name: 'Общий раздел',
        description: 'Обсуждение всего, что не вошло в другие разделы',
    },
    {
        code: 'articles',
        name: 'Обсуждение статей',
        description: 'Вопросы по статьям энциклопедии',
    },
    {
        code: 'news',
        name: 'Обсуждение новостей',
        description: 'Вопросы по новостям',
    },
];

export function createForumMessageDto(overrides: Partial<ForumMessageDto> = {}, index = 1): ForumMessageDto {
    return {
        id: index,
        parentId: null,
        author: { id: 101, name: 'Иванов И.И.' },
        postedAt: '2025-03-15T07:00:00+00:00',
        html: `<p>Сообщение ${index}</p>`,
        ...overrides,
    };
}

/** A message as the writes, still on v1, answer with it: the author is the reader, named by login. */
export function createForumMessageV1Dto(overrides: Partial<ForumMessageV1Dto> = {}): ForumMessageV1Dto {
    return {
        id: 1,
        parentId: 0,
        author: { name: mockUsers.authenticated.name, login: mockUsers.authenticated.login },
        createdAt: '2025-03-15T10:00:00+03:00',
        html: '<p>Сообщение 1</p>',
        ...overrides,
    };
}

/** One page holding every message it is given, so no load-more control appears. */
export function createForumTopicPage(topic: ForumTopicDto, messages: readonly ForumMessageDto[]): ForumTopicPageDto {
    return {
        topic,
        messages: {
            items: messages,
            total: messages.length,
            page: 1,
            pageSize: Math.max(messages.length, 1),
            totalPages: 1,
        },
    };
}

/** One page of a topic whose messages span several pages of `pageSize`. */
export function createForumTopicPageOf(
    topic: ForumTopicDto,
    messages: readonly ForumMessageDto[],
    page: number,
    pageSize: number,
): ForumTopicPageDto {
    return {
        topic,
        messages: {
            items: messages.slice((page - 1) * pageSize, page * pageSize),
            total: messages.length,
            page,
            pageSize,
            totalPages: Math.ceil(messages.length / pageSize),
        },
    };
}

/** What the server answers a reply with: the message as it was stored, approved unless said otherwise. */
export function createForumPostedMessageDto(message: ForumMessageV1Dto, approved = true): ForumPostedMessageDto {
    return { message, approved };
}

/** What the server answers a new topic with. */
export function createForumCreatedTopicDto(
    topicId: number,
    message: ForumMessageV1Dto,
    approved = true,
): ForumCreatedTopicDto {
    return { topicId, message, approved };
}
