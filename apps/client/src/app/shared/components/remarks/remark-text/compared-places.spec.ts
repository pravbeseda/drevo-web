import { ComparedTexts, findCompared, quoteOfCompared } from './compared-places';
import { alignDiff, TextChange } from '../../../helpers/align-diff';
import { RemarkQuote } from '@drevo-web/shared';
import type { DiffChange } from '@drevo-web/shared/diff';
import { TextRange } from '@drevo-web/shared/places';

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

    describe('with removed letters among the chosen ones', () => {
        type DrawnPiece = readonly [type: DiffChange['type'], text: string, isChosen?: 'chosen'];

        const chosenIn = (drawn: readonly DrawnPiece[], isOlder: boolean): TextRange | undefined => {
            const ranges: TextRange[] = [];
            let at = 0;
            for (const [type, text, isChosen] of drawn.filter(([type]) => type !== (isOlder ? 'insert' : 'delete'))) {
                if (isChosen && isOlder === (type === 'delete')) {
                    ranges.push({ from: at, to: at + text.length });
                }
                at += text.length;
            }
            return ranges.length > 0 ? { from: ranges[0].from, to: ranges[ranges.length - 1].to } : undefined;
        };
        const textWithout = (drawn: readonly DrawnPiece[], left: DiffChange['type']): string =>
            drawn.map(([type, text]) => (type === left ? '' : text)).join('');
        const quoteIn = (drawn: readonly DrawnPiece[]): string | undefined => {
            const older = textWithout(drawn, 'insert');
            const newer = textWithout(drawn, 'delete');
            const pieces = drawn.map(([type, text]) => ({ type, text }));
            return quoteOfCompared(
                { older: chosenIn(drawn, true), newer: chosenIn(drawn, false) },
                { older: { versionId: 690, text: older }, newer: { versionId: 700, text: newer } },
                alignDiff(older, newer, pieces)?.changes ?? [],
            )?.text;
        };

        // CodeMirror compares by letters, and so a letter may be gone out of a word that is still there.
        it.each<readonly [words: string, drawn: readonly DrawnPiece[]]>([
            [
                '1852',
                [
                    ['equal', 'в '],
                    ['equal', '185', 'chosen'],
                    ['delete', '0', 'chosen'],
                    ['insert', '2'],
                ],
            ],
            [
                '1852',
                [
                    ['equal', 'в 18'],
                    ['equal', '5', 'chosen'],
                    ['delete', '0', 'chosen'],
                    ['insert', '2'],
                ],
            ],
            [
                '1852',
                [
                    ['equal', 'в 185'],
                    ['delete', '0', 'chosen'],
                    ['insert', '2', 'chosen'],
                ],
            ],
            [
                'предверии',
                [
                    ['equal', 'в пр'],
                    ['equal', 'ед', 'chosen'],
                    ['delete', 'д', 'chosen'],
                    ['equal', 'верии'],
                ],
            ],
            [
                'предверии',
                [
                    ['equal', 'в пред'],
                    ['delete', 'д', 'chosen'],
                    ['equal', 'ве', 'chosen'],
                    ['equal', 'рии'],
                ],
            ],
            [
                'храм сто',
                [
                    ['equal', 'два храм'],
                    ['delete', 'ы', 'chosen'],
                    ['equal', ' сто', 'chosen'],
                    ['equal', 'ят'],
                ],
            ],
        ])('should quote whole a word that lost a letter: %s', (words, drawn) => {
            expect(quoteIn(drawn)).toBe(words);
        });

        it.each<readonly [words: string, drawn: readonly DrawnPiece[]]>([
            [
                'ear the riv',
                [
                    ['equal', 'built n'],
                    ['equal', 'ear the ', 'chosen'],
                    ['delete', 'old ', 'chosen'],
                    ['equal', 'riv', 'chosen'],
                    ['equal', 'er'],
                ],
            ],
            [
                'won',
                [
                    ['equal', 'was '],
                    ['delete', 'great', 'chosen'],
                    ['insert', 'won', 'chosen'],
                    ['insert', 'derful'],
                ],
            ],
            [
                'as',
                [
                    ['equal', 'w'],
                    ['equal', 'as ', 'chosen'],
                    ['delete', 'great', 'chosen'],
                    ['insert', 'wonderful'],
                ],
            ],
            [
                'ве',
                [
                    ['equal', 'в пред'],
                    ['delete', 'д'],
                    ['delete', ',', 'chosen'],
                    ['equal', 'ве', 'chosen'],
                    ['equal', 'рии'],
                ],
            ],
            [
                'ду',
                [
                    ['equal', 'в 185'],
                    ['delete', '0'],
                    ['insert', '2'],
                    ['equal', ' го'],
                    ['equal', 'ду ', 'chosen'],
                    ['delete', 'старом', 'chosen'],
                    ['insert', 'новом'],
                ],
            ],
        ])(
            'should leave the ends alone where no chosen letter is gone out of a word that is left: %s',
            (words, drawn) => {
                expect(quoteIn(drawn)).toBe(words);
            },
        );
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
