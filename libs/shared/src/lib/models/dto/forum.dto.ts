export interface ForumSectionDto {
    /** Text id of a forum section, e.g. "common". */
    readonly code: string;
    readonly name: string;
    readonly description: string;
}

export interface ForumSectionsResponseDto {
    readonly items: readonly ForumSectionDto[];
}

/** The article or the news item a topic is about. */
export interface ForumPageLinkDto {
    readonly id: number;
    readonly title: string;
}

export interface ForumTopicSectionDto {
    readonly code: string;
    readonly name: string;
}

export interface ForumAuthorDto {
    /** `users.id`; null for a guest. */
    readonly id: number | null;
    /** Null for an account without a name. */
    readonly name: string | null;
}

export interface ForumLastMessageDto {
    readonly id: number;
    readonly author: ForumAuthorDto;
    readonly postedAt: string;
    /** Empty when the message has no text of its own. */
    readonly excerpt: string;
}

/** A topic, in the list and opened alike. */
export interface ForumTopicDto {
    readonly id: number;
    readonly title: string;
    readonly section: ForumTopicSectionDto;
    readonly article: ForumPageLinkDto | null;
    readonly news: ForumPageLinkDto | null;
    /** Null when no message is left in the topic, as `lastMessage` is. */
    readonly author: ForumAuthorDto | null;
    readonly createdAt: string;
    readonly pinned: boolean;
    readonly replyCount: number;
    readonly lastMessage: ForumLastMessageDto | null;
    /** Approved messages past the reader's read watermark, not written by the reader. */
    readonly unreadCount: number;
    /** The oldest of them; null when `unreadCount` is `0`. */
    readonly firstUnreadId: number | null;
}

export interface ForumTopicListResponseDto {
    readonly items: readonly ForumTopicDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export interface ForumMessageDto {
    readonly id: number;
    /** The answered message; null on the first message and on an answer to the topic itself. */
    readonly parentId: number | null;
    readonly author: ForumAuthorDto;
    readonly postedAt: string;
    /** Server-rendered wiki HTML. */
    readonly html: string;
}

export interface ForumMessageListResponseDto {
    readonly items: readonly ForumMessageDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}

export interface ForumTopicPageDto {
    readonly topic: ForumTopicDto;
    readonly messages: ForumMessageListResponseDto;
}

export interface ForumCreateTopicRequestDto {
    readonly part: string;
    /** The article or news item the topic hangs off; left out for a plain section topic. */
    readonly partId?: number;
    readonly title: string;
    readonly text: string;
}

export interface ForumReplyRequestDto {
    readonly text: string;
    /** The answered message; left out to answer the topic itself. */
    readonly parentId?: number;
}

/** A message as the writes, still on v1, answer with it. */
export interface ForumMessageV1Dto {
    readonly id: number;
    /** `0` on the first message, the topic's id on an answer to the topic itself. */
    readonly parentId: number;
    readonly author: {
        readonly name: string;
        readonly login?: string;
    };
    readonly createdAt: string | null;
    /** Server-rendered wiki HTML. */
    readonly html: string;
}

export interface ForumPostedMessageDto {
    readonly message: ForumMessageV1Dto;
    /** False while the post waits for a moderator. */
    readonly approved: boolean;
}

export interface ForumCreatedTopicDto extends ForumPostedMessageDto {
    readonly topicId: number;
}

/** How many messages the reader has not read across the whole forum. */
export interface ForumUnreadCountDto {
    readonly unreadCount: number;
}

/** What is left unread in a topic after its read watermark moved. */
export interface ForumReadStateDto {
    readonly unreadCount: number;
    /** Absent when `unreadCount` is `0`. */
    readonly firstUnreadId?: number;
}

/** The topic a message belongs to — what the legacy `forum/<id>` address resolves through. */
export interface ForumMessageTopicDto {
    readonly topicId: number;
}
