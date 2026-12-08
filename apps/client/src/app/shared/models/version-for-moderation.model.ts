import { ArticleVersion } from '@drevo-web/shared';

export type VersionForModeration = Pick<
    ArticleVersion,
    'articleId' | 'versionId' | 'title' | 'approved' | 'comment' | 'author' | 'date'
>;
