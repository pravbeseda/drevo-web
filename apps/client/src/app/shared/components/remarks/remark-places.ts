import { FoundWords } from './remark-text/remark-surface';
import { Remark, RemarkQuote } from '@drevo-web/shared';

/** In the order of the text: those on the whole edit, those whose words are found in what is on the screen, and the rest. */
export function sortByPlace(
    remarks: readonly Remark[],
    find: (quote: RemarkQuote) => FoundWords | undefined,
): readonly Remark[] {
    const ranks = new Map(remarks.map(({ id, quote }) => [id, quote ? (find(quote)?.order ?? Infinity) : -1]));
    const rank = ({ id }: Remark): number => ranks.get(id) ?? Infinity;

    return [...remarks].sort((a, b) => {
        const [first, second] = [rank(a), rank(b)];
        return first === second ? 0 : first - second;
    });
}
