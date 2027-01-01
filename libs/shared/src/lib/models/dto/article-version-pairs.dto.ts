import { PageVersionDto } from './page.dto';

interface ComparedVersionDto {
    readonly version: PageVersionDto;
    /** The text as wiki markup, its lines ended by `\n` alone. */
    readonly markup: string;
}

/** A version beside the one it is compared with (GET /api/v2/article-versions/{id}/comparison, the same for the news). */
export interface VersionComparisonDto extends ComparedVersionDto {
    readonly page: { readonly id: number; readonly title: string };
    /** Null for a version with nothing before it, unless another was asked for. */
    readonly base: ComparedVersionDto | null;
}
