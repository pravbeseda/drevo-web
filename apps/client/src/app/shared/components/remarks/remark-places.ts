import { Remark, RemarkPlace, RemarkQuote } from '@drevo-web/shared';

/** The place of the words in the markup of a version; undefined when they were chosen in another one, or stand in no markup. */
export function placeIn(quote: RemarkQuote | undefined, versionId: number): RemarkPlace | undefined {
    return quote?.place?.versionId === versionId ? quote.place : undefined;
}

/** In the order of the text: those on the whole edit, those with a place in the version, and the rest. */
export function sortByPlace(remarks: readonly Remark[], versionId: number): readonly Remark[] {
    const rank = ({ quote }: Remark): number => (quote ? (placeIn(quote, versionId)?.from ?? Infinity) : -1);

    return [...remarks].sort((a, b) => {
        const [first, second] = [rank(a), rank(b)];
        return first === second ? 0 : first - second;
    });
}
