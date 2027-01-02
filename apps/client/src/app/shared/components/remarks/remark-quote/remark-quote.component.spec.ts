import { RemarkQuoteComponent } from './remark-quote.component';
import { createComponentFactory } from '@ngneat/spectator/jest';

describe('RemarkQuoteComponent', () => {
    const createComponent = createComponentFactory(RemarkQuoteComponent);

    it('should show the words the remark is about', () => {
        const spectator = createComponent({ props: { quote: { text: 'сгорел весной' } } });

        expect(spectator.query('[data-testid="remark-quote"]')).toHaveExactTrimmedText('сгорел весной');
    });

    it('should say that a remark without words is about the whole edit', () => {
        const spectator = createComponent({ props: { quote: undefined } });

        expect(spectator.query('[data-testid="remark-quote"]')).toHaveExactTrimmedText('Ко всей правке');
    });

    it('should lead to words that stand in the text on the screen, and only to those', () => {
        const spectator = createComponent({ props: { quote: { text: 'сгорел весной' } } });
        const shown = jest.fn();
        spectator.output('shown').subscribe(shown);
        expect(spectator.query('button')).toBeNull();

        spectator.setInput('canShow', true);
        spectator.click('button');

        expect(spectator.query('button')).toHaveAttribute('aria-label', 'Показать в тексте: сгорел весной');
        expect(shown).toHaveBeenCalledTimes(1);
    });
});
