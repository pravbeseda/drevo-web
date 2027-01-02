import { DiffChange, JsDiffEngine } from '@drevo-web/shared/diff';
import { alignDiff } from './align-diff';

describe('alignDiff', () => {
    const piecesOf = (older: string, newer: string): readonly DiffChange[] =>
        new JsDiffEngine().computeDiff(older, newer);

    it('should say where each piece of the engine stands in both texts', () => {
        const pieces: readonly DiffChange[] = [
            { type: 'equal', text: 'было ' },
            { type: 'delete', text: 'старое' },
            { type: 'insert', text: 'новое' },
            { type: 'equal', text: ' слово' },
        ];

        expect(alignDiff('было старое слово', 'было новое слово', pieces)?.spans).toEqual([
            { fromA: 0, toA: 5, fromB: 0, toB: 5 },
            { fromA: 5, toA: 11, fromB: 5, toB: 5 },
            { fromA: 11, toA: 11, fromB: 5, toB: 10 },
            { fromA: 11, toA: 17, fromB: 10, toB: 16 },
        ]);
    });

    it('should not let a whitespace or a mark the engine dropped shift what follows', () => {
        const older = 'один  два ́три четыре';
        const newer = 'один два ́три пять';
        const pieces = piecesOf(older, newer);

        const { spans = [] } = alignDiff(older, newer, pieces) ?? {};

        const removed = spans[pieces.findIndex(({ type }) => type === 'delete')];
        const added = spans[pieces.findIndex(({ type }) => type === 'insert')];
        expect(older.slice(removed.fromA, removed.toA)).toBe('четыре');
        expect(newer.slice(added.fromB, added.toB)).toBe('пять');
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
