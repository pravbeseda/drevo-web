/** Request body of POST /api/v2/wiki/link-check: the targets of the links as they are typed, 500 at most. */
export interface LinkCheckRequestDto {
    readonly targets: readonly string[];
}

export interface LinkCheckResponseDto {
    /** Those of the targets that lead to no article, exactly as they were sent; all the others do. */
    readonly missing: readonly string[];
}

/** Request body of POST /api/v2/wiki/preview. */
export interface WikiPreviewRequestDto {
    readonly kind: 'article' | 'news';
    readonly markup: string;
    /** The news item being edited; left out for a new one and for an article. */
    readonly newsId?: number;
}

export interface WikiPreviewResponseDto {
    readonly html: string;
}
