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
});
