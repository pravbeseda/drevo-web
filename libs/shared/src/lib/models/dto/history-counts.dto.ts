/** What waits for a moderator (GET /api/v2/moderation-counts). */
export interface HistoryCountsDto {
    readonly articles: number;
    readonly news: number;
    readonly pictures: number;
}
