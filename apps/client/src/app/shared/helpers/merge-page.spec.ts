import { mergePage } from './merge-page';

interface Row {
    readonly id: number;
    readonly text: string;
}

const row = (id: number, text = ''): Row => ({ id, text });
const idOf = (item: Row): number => item.id;

describe('mergePage', () => {
    it('puts the page below the loaded rows', () => {
        expect(mergePage([row(5), row(4)], [row(3), row(2)], idOf)).toEqual([row(5), row(4), row(3), row(2)]);
    });

    it('keeps a repeated row in its place, with the data of the page', () => {
        expect(mergePage([row(5), row(4, 'old')], [row(4, 'new'), row(3)], idOf)).toEqual([
            row(5),
            row(4, 'new'),
            row(3),
        ]);
    });
});
