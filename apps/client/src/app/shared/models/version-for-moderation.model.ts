import { ArticleVersion } from '@drevo-web/shared';

export type VersionForModeration = Pick<
    ArticleVersion,
    'articleId' | 'versionId' | 'approved' | 'comment' | 'author' | 'date'
>;
