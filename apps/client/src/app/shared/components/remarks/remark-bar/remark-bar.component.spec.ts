import { RemarkBarComponent } from './remark-bar.component';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const WORDS = '[data-testid="remark-bar-words"]';
const WRITE = '[data-testid="remark-bar-write"]';
const CANCEL = '[data-testid="remark-bar-cancel"]';
const SHOWN = '[data-testid="remark-bar-shown"]';
const TO_CARD = '[data-testid="remark-bar-to-card"]';

describe('RemarkBarComponent', () => {
    let spectator: Spectator<RemarkBarComponent>;

    const createComponent = createComponentFactory(RemarkBarComponent);

    it('should stay away while there is nothing to say', () => {
        spectator = createComponent();

        expect(spectator.element).toBeEmpty();
    });

    it('should name the chosen words and offer to write about them', () => {
        spectator = createComponent({ props: { words: 'сгорел весной' } });
        const written = jest.fn();
        const cancelled = jest.fn();
        spectator.output('written').subscribe(written);
        spectator.output('cancelled').subscribe(cancelled);

        expect(spectator.query(WORDS)).toHaveExactTrimmedText('Выделено: «сгорел весной»');
        spectator.click(WRITE);
        spectator.click(CANCEL);

        expect(written).toHaveBeenCalledTimes(1);
        expect(cancelled).toHaveBeenCalledTimes(1);
    });

    it('should hold what the remark says after a jump to its words, with the way back', () => {
        spectator = createComponent({ props: { shown: '№ 3: Нужен источник' } });
        const requested = jest.fn();
        spectator.output('cardRequested').subscribe(requested);

        expect(spectator.query(SHOWN)).toHaveExactTrimmedText('№ 3: Нужен источник');
        spectator.click(TO_CARD);

        expect(requested).toHaveBeenCalledTimes(1);
    });

    it('should put the chosen words first', () => {
        spectator = createComponent({ props: { words: 'сгорел весной', shown: '№ 3: Нужен источник' } });

        expect(spectator.query(WORDS)).toBeTruthy();
        expect(spectator.query(SHOWN)).toBeNull();
    });
});
