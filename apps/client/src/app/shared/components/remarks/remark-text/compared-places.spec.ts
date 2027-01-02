import { ComparedTexts, findCompared, quoteOfCompared } from './compared-places';
import { TextChange } from '../../../helpers/align-diff';
import { RemarkQuote } from '@drevo-web/shared';

const OLDER = 'Храм сгорел весной 1911 года, восстановлен в 1913.';
const NEWER = 'Каменный храм сгорел весной 1911 года.';
const CHANGES: readonly TextChange[] = [
    { fromA: 0, toA: 4, fromB: 0, toB: 13 },
    { fromA: 28, toA: 49, fromB: 37, toB: 37 },
];
const TEXTS: ComparedTexts = {
    older: { versionId: 690, text: OLDER },
    newer: { versionId: 700, text: NEWER },
};

const rangeOf = (text: string, words: string): { readonly from: number; readonly to: number } => {
    const from = text.indexOf(words);
    return { from, to: from + words.length };
};
const quote = (versionId: number, text: string, words: string): RemarkQuote => ({
    text: words,
    place: { versionId, ...rangeOf(text, words) },
});

describe('findCompared', () => {
    const find = (sought: RemarkQuote): ReturnType<typeof findCompared> => findCompared(sought, TEXTS, CHANGES);

    it('should find words of the newer text where they stand', () => {
        const at = rangeOf(NEWER, 'Каменный храм');

        expect(find(quote(700, NEWER, 'Каменный храм'))).toEqual({ ...at, order: at.from });
    });

    it('should find words of the older text in the newer, where they did not change', () => {
        const at = rangeOf(NEWER, 'весной 1911');

        expect(find(quote(690, OLDER, 'весной 1911'))).toEqual({ ...at, order: at.from });
    });

    it('should not stretch over what was added next to them', () => {
        const at = rangeOf(NEWER, ' сгорел');

        expect(find(quote(690, OLDER, ' сгорел'))).toEqual({ ...at, order: at.from });
    });

    it('should leave words the edit removed in the older text, in the order of the newer', () => {
        const words = 'года, восстановлен в 1913';

        expect(find(quote(690, OLDER, words))).toEqual({
            ...rangeOf(OLDER, words),
            order: NEWER.indexOf('года'),
            isOlder: true,
            unchanged: [{ fromA: 24, toA: 28, fromB: 33, toB: 37 }],
        });
    });

    it('should tell what is left of them on both sides of the removed words', () => {
        const older = 'в 1850 году';
        const texts: ComparedTexts = {
            older: { versionId: 690, text: older },
            newer: { versionId: 700, text: 'в 1852 году' },
        };
        const changes = [{ fromA: 5, toA: 6, fromB: 5, toB: 6 }];

        expect(findCompared(quote(690, older, older), texts, changes)?.unchanged).toEqual([
            { fromA: 0, toA: 5, fromB: 0, toB: 5 },
            { fromA: 6, toA: 11, fromB: 6, toB: 11 },
        ]);
    });

    it('should not take a change of blanks for a removal', () => {
        const texts: ComparedTexts = {
            older: { versionId: 690, text: 'один  два' },
            newer: { versionId: 700, text: 'один два' },
        };
        const changes = [{ fromA: 4, toA: 6, fromB: 4, toB: 5 }];

        expect(findCompared(quote(690, 'один  два', 'один  два'), texts, changes)).toEqual({
            from: 0,
            to: 8,
            order: 0,
        });
    });

    it('should find nothing of another version, or without a place', () => {
        expect(find(quote(1, NEWER, 'храм'))).toBeUndefined();
        expect(find({ text: 'Портрет' })).toBeUndefined();
    });
});

describe('quoteOfCompared', () => {
    const quoteOf = (
        selected: Parameters<typeof quoteOfCompared>[0],
        texts: ComparedTexts = TEXTS,
    ): RemarkQuote | undefined => quoteOfCompared(selected, texts, CHANGES);

    it('should quote the newer text, its blanks made one', () => {
        const texts = { ...TEXTS, newer: { versionId: 700, text: 'Раз\n\n два.' } };

        expect(quoteOf({ newer: { from: 0, to: 9 } }, texts)).toEqual({
            text: 'Раз два',
            place: { versionId: 700, from: 0, to: 9 },
        });
    });

    it('should leave the blanks around the words out', () => {
        expect(quoteOf({ newer: { from: 8, to: 14 } })).toEqual(quote(700, NEWER, 'храм'));
    });

    it('should quote the older text when words the edit removed are chosen alone', () => {
        expect(quoteOf({ older: rangeOf(OLDER, 'восстановлен') })).toEqual(quote(690, OLDER, 'восстановлен'));
    });

    it('should quote an old line as it was when a removed word is among the chosen', () => {
        const words = '1911 года, восстановлен';

        expect(quoteOf({ older: rangeOf(OLDER, words) })).toEqual(quote(690, OLDER, words));
    });

    it('should lead words chosen in an old line to the newer text, where they did not change', () => {
        expect(quoteOf({ older: rangeOf(OLDER, 'весной 1911') })).toEqual(quote(700, NEWER, 'весной 1911'));
    });

    it('should quote the newer text alone when words of both are chosen', () => {
        expect(quoteOf({ older: rangeOf(OLDER, 'восстановлен'), newer: rangeOf(NEWER, 'года') })).toEqual(
            quote(700, NEWER, 'года'),
        );
    });

    // CodeMirror compares by letters: of 1850 and 1852 it draws «185», the removed «0» and the added «2».
    it('should quote a word of the newer text whole when a removed letter of it is chosen', () => {
        const texts: ComparedTexts = {
            older: { versionId: 690, text: 'в 1850 году' },
            newer: { versionId: 700, text: 'в 1852 году' },
        };

        const changes = [{ fromA: 5, toA: 6, fromB: 5, toB: 6 }];

        expect(quoteOfCompared({ older: { from: 5, to: 6 }, newer: { from: 2, to: 5 } }, texts, changes)).toEqual({
            text: '1852',
            place: { versionId: 700, from: 2, to: 6 },
        });
        expect(quoteOfCompared({ newer: { from: 2, to: 5 } }, texts, changes)?.text).toBe('185');
    });

    it('should leave the ends alone when the removed word is not theirs', () => {
        const texts: ComparedTexts = {
            older: { versionId: 690, text: 'built near the old river' },
            newer: { versionId: 700, text: 'built near the river' },
        };
        const changes = [{ fromA: 15, toA: 19, fromB: 15, toB: 15 }];

        const chosen = quoteOfCompared({ older: { from: 15, to: 19 }, newer: { from: 7, to: 18 } }, texts, changes);

        expect(chosen?.text).toBe('ear the riv');
    });

    it('should quote the older text when nothing but blanks are chosen in the newer', () => {
        expect(quoteOf({ older: rangeOf(OLDER, 'восстановлен'), newer: { from: 8, to: 9 } })).toEqual(
            quote(690, OLDER, 'восстановлен'),
        );
    });

    it('should quote nothing where no word is chosen', () => {
        expect(quoteOf({})).toBeUndefined();
        expect(quoteOf({ newer: { from: 8, to: 9 } })).toBeUndefined();
        expect(quoteOf({ older: rangeOf(OLDER, ', ') })).toBeUndefined();
    });

    it('should cut words longer than the API takes, and not their place', () => {
        const text = 'слово '.repeat(500).trim();

        const long = quoteOf({ newer: { from: 0, to: text.length } }, { ...TEXTS, newer: { versionId: 700, text } });

        expect(long?.text).toHaveLength(2000);
        expect(long?.place).toEqual({ versionId: 700, from: 0, to: text.length });
    });
});
