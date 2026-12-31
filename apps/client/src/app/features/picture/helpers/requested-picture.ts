import { Picture, PicturePending } from '@drevo-web/shared';

/** The picture as the request would make it. */
export function requestedPicture({ picture, title, source, imageUrl }: PicturePending): Picture {
    return {
        ...picture,
        title: title ?? picture.title,
        source: source ?? picture.source,
        imageUrl: imageUrl ?? picture.imageUrl,
    };
}
