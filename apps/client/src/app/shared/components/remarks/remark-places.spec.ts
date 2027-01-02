import { sortByPlace } from './remark-places';
import { FoundWords } from './remark-text/remark-surface';
import { createRemark } from './remarks.testing';
import { RemarkQuote } from '@drevo-web/shared';

const quote = (from: number, versionId = 700): RemarkQuote => ({
    text: 'слова',
    place: { versionId, from, to: from + 5 },
});
const find = ({ place }: RemarkQuote): FoundWords | undefined =>
    place?.versionId === 700 ? { from: place.from, to: place.to, order: place.from } : undefined;

describe('sortByPlace', () => {
    it('should go as the text goes, those on the whole edit first and those without a place here last', () => {
        const remarks = [
            createRemark({ id: 1, quote: quote(50) }),
            createRemark({ id: 2, quote: quote(10, 690) }),
            createRemark({ id: 3, quote: quote(20) }),
            createRemark({ id: 4 }),
            createRemark({ id: 5, quote: { text: 'Портрет' } }),
            createRemark({ id: 6 }),
        ];

        expect(sortByPlace(remarks, find).map(remark => remark.id)).toEqual([4, 6, 3, 1, 2, 5]);
        expect(remarks[0].id).toBe(1);
    });
});
