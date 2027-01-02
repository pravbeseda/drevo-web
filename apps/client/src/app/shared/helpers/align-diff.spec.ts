import { DiffChange, JsDiffEngine } from '@drevo-web/shared/diff';
import { alignDiff } from './align-diff';

describe('alignDiff', () => {
    const piecesOf = (older: string, newer: string): readonly DiffChange[] =>
        new JsDiffEngine().computeDiff(older, newer);

    it('should say where the letters of each piece stand in its text', () => {
        const pieces: readonly DiffChange[] = [
            { type: 'equal', text: 'было ' },
            { type: 'delete', text: 'старое' },
            { type: 'insert', text: 'новое' },
            { type: 'equal', text: ' слово' },
        ];

        expect(alignDiff('было старое слово', 'было новое слово', pieces)?.runs).toEqual([
            [{ at: 0, length: 5, from: 0 }],
            [{ at: 0, length: 6, from: 5 }],
            [{ at: 0, length: 5, from: 5 }],
            [{ at: 0, length: 6, from: 10 }],
        ]);
    });

    it('should not let a blank or a mark the engine passes over shift what follows', () => {
        const older = 'один  два ́три четыре';
        const newer = 'один два ́три пять';
        const pieces = piecesOf(older, newer);

        const { runs = [] } = alignDiff(older, newer, pieces) ?? {};

        for (const [index, { type, text }] of pieces.entries()) {
            const source = type === 'delete' ? older : newer;
            for (const { at, length, from } of runs[index]) {
                expect(source.slice(from, from + length)).toBe(text.slice(at, at + length));
            }
        }
        expect(runs.flat().reduce((sum, { length }) => sum + length, 0)).toBeGreaterThan(newer.length - 3);
    });

    it('should join what was removed and added side by side into one change', () => {
        expect(alignDiff('было так', 'стало так', piecesOf('было так', 'стало так'))?.changes).toEqual([
            { fromA: 0, toA: 4, fromB: 0, toB: 5 },
        ]);
    });

    it('should say nothing when the pieces are of other texts', () => {
        expect(alignDiff('старый', 'новый', [{ type: 'equal', text: 'другой текст' }])).toBeUndefined();
    });
});
