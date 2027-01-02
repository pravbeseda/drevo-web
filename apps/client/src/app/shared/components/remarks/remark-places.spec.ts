import { placeIn, sortByPlace } from './remark-places';
import { createRemark } from './remarks.testing';
import { RemarkQuote } from '@drevo-web/shared';

const quote = (from: number, versionId = 700): RemarkQuote => ({
    text: 'слова',
    place: { versionId, from, to: from + 5 },
});

describe('placeIn', () => {
    it('should give the place in the version it was chosen in, and in no other', () => {
        expect(placeIn(quote(10), 700)).toEqual({ versionId: 700, from: 10, to: 15 });
        expect(placeIn(quote(10), 701)).toBeUndefined();
        expect(placeIn({ text: 'Портрет' }, 700)).toBeUndefined();
        expect(placeIn(undefined, 700)).toBeUndefined();
    });
});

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

        expect(sortByPlace(remarks, 700).map(remark => remark.id)).toEqual([4, 6, 3, 1, 2, 5]);
        expect(remarks[0].id).toBe(1);
    });
});
