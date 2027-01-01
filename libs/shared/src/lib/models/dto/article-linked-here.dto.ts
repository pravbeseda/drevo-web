export interface ArticleLinkedHereItemDto {
    readonly id: number;
    readonly title: string;
    /** The title as HTML, with what the search found in `<mark>`; null outside a search. */
    readonly highlightedTitle: string | null;
}

export interface ArticleLinkedHereResponseDto {
    readonly items: readonly ArticleLinkedHereItemDto[];
    readonly total: number;
    readonly page: number;
    readonly pageSize: number;
    readonly totalPages: number;
}
