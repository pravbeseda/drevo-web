import {
    PictureDto,
    PictureMemberDto,
    PictureRequestDto,
    PictureShowingPageDto,
    PicturesListResponseDto,
    PictureUsageDto,
    PictureV1Dto,
} from '@drevo-web/shared';

/** Nobody of `mockUsers`, so a picture or a request is the reader's own only where a test says so. */
const mockPictureMember: PictureMemberDto = { id: 501, name: 'Пётр Петров' };

/** Create a single PictureDto with overrides */
export function createPictureDto(overrides: Partial<PictureDto> = {}, index = 1): PictureDto {
    const id = overrides.id ?? index;
    return {
        id,
        title: `Иллюстрация ${index}`,
        highlightedTitle: null,
        source: `Источник ${index}`,
        imageUrl: `/images/folder${index}/${id}.jpg?v=1`,
        thumbnailUrl: `/images/thumbs/folder${index}/${id}.jpg?v=1`,
        width: 800,
        height: 600,
        uploader: mockPictureMember,
        uploadedAt: '2025-01-15T12:00:00+00:00',
        ...overrides,
    };
}

/** Create a list of PictureDtos */
export function createPictureDtoList(count: number, startId = 1): PictureDto[] {
    return Array.from({ length: count }, (_, i) => createPictureDto({}, startId + i));
}

/** Create a paginated pictures list response */
export function createPicturesListResponse(
    items: readonly PictureDto[],
    overrides: Partial<Omit<PicturesListResponseDto, 'items'>> = {},
): PicturesListResponseDto {
    const total = overrides.total ?? items.length;
    const pageSize = overrides.pageSize ?? 25;
    return {
        items,
        total,
        page: overrides.page ?? 1,
        pageSize,
        // The API counts at least one page, an empty list included.
        totalPages: overrides.totalPages ?? Math.max(1, Math.ceil(total / pageSize)),
    };
}

/** Create a page that shows a picture: an article or a news item */
export function createPictureShowingPageDto(
    overrides: Partial<PictureShowingPageDto> = {},
    index = 1,
): PictureShowingPageDto {
    return {
        id: index,
        title: `Статья ${index}`,
        ...overrides,
    };
}

/** Create a PictureRequestDto with overrides; the picture it is about is `picture` */
export function createPictureRequestDto(overrides: Partial<PictureRequestDto> = {}, index = 1): PictureRequestDto {
    return {
        id: index,
        type: 'edit',
        picture: createPictureDto({}, index),
        title: `Новый заголовок ${index}`,
        source: null,
        imageUrl: null,
        reason: null,
        requester: mockPictureMember,
        requestedAt: '2025-01-15T12:00:00+00:00',
        ...overrides,
    };
}

/** Create a picture as the v1 writes answer it (#673) */
export function createPictureV1Dto(overrides: Partial<PictureV1Dto> = {}): PictureV1Dto {
    return {
        pic_id: 1,
        pic_folder: 'folder1',
        pic_title: 'Иллюстрация 1',
        pic_source: 'Источник 1',
        pic_user: mockPictureMember.name,
        pic_date: '2025-01-15T12:00:00+00:00',
        pic_width: 800,
        pic_height: 600,
        ...overrides,
    };
}

const noUsage: PictureUsageDto = { articles: [], news: [] };

/** Pre-built mock data sets for common scenarios */
export const mockPictureData = {
    /** List of 25 pictures (full page) */
    fullPage: createPictureDtoList(25),

    /** The pages that show a picture */
    usage: {
        ...noUsage,
        articles: [
            createPictureShowingPageDto({ id: 10, title: 'Первая статья' }),
            createPictureShowingPageDto({ id: 20, title: 'Вторая статья' }),
        ],
    } satisfies PictureUsageDto,

    /** No page shows the picture, so it may be deleted */
    noUsage,
};
