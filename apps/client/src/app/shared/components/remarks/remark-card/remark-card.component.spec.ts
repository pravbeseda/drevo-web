import { createRemark } from '../remarks.testing';
import { RemarkCardComponent } from './remark-card.component';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { Remark } from '@drevo-web/shared';
import { ModalService } from '@drevo-web/ui/modal';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { provideRouter } from '@angular/router';

const DELETE = '[data-testid="remark-delete"]';
const CONFIRM = '[data-testid="remark-delete-confirm"]';
const CANCEL = '[data-testid="remark-delete-cancel"]';
const QUESTION = '[data-testid="remark-delete-question"]';
const VERSION_LINK = '[data-testid="remark-version-link"]';
const REFUSAL = '[data-testid="remark-delete-refusal"]';

describe('RemarkCardComponent', () => {
    let spectator: Spectator<RemarkCardComponent>;
    const deleted = jest.fn();

    const createComponent = createComponentFactory({
        component: RemarkCardComponent,
        providers: [mockLoggerProvider(), provideRouter([])],
        mocks: [ModalService],
    });

    const create = (remark: Partial<Remark> = {}): void => {
        deleted.mockClear();
        spectator = createComponent({ props: { remark: createRemark(remark) } });
        spectator.output('deleteConfirmed').subscribe(deleted);
    };

    it('should tell the number, the writer, the time, the words and the text', () => {
        create({ quote: { text: 'сгорел весной' }, text: 'Нужен источник, см. https://example.com' });

        expect(spectator.element).toContainText('№ 3');
        expect(spectator.element).toContainText('Ольга П.');
        expect(spectator.element).toContainText('января 2027');
        expect(spectator.element).toContainText('сгорел весной');
        expect(spectator.query('[data-testid="remark-text"] a')).toHaveAttribute('href', 'https://example.com');
    });

    describe('about words of the text', () => {
        const quote = { text: 'сгорел весной' };
        const shown = jest.fn();

        beforeEach(() => {
            shown.mockClear();
            create({ quote, text: 'Нужен источник https://example.com', allowed: ['delete'] });
            spectator.output('shown').subscribe(shown);
            spectator.setInput('canShow', true);
        });

        it('should lead to them from anywhere on the card', () => {
            spectator.click('[data-testid="remark-text"]');
            spectator.click('[data-testid="remark-quote"]');

            expect(shown).toHaveBeenCalledTimes(2);
        });

        it('should leave its own buttons and links to do their work', () => {
            spectator.click('[data-testid="user-link"]');
            spectator.query('[data-testid="remark-text"] a')?.addEventListener('click', e => e.preventDefault());
            spectator.click('[data-testid="remark-text"] a');
            spectator.click(DELETE);

            expect(shown).not.toHaveBeenCalled();
        });

        it('should not take the reader away from words of the card they are selecting', () => {
            getSelection()?.selectAllChildren(spectator.element);

            spectator.click('[data-testid="remark-text"]');

            expect(shown).not.toHaveBeenCalled();
            getSelection()?.removeAllRanges();
        });

        it('should lead nowhere where the words are not on the screen', () => {
            spectator.setInput('canShow', false);

            spectator.click('[data-testid="remark-text"]');

            expect(shown).not.toHaveBeenCalled();
        });
    });

    it('should lead to the version it was written to, where its words stand', () => {
        create({ quote: { text: 'сгорел весной' } });
        expect(spectator.query(VERSION_LINK)).toBeNull();

        spectator.setInput('elsewhere', { url: '/articles/5/version/690', label: 'Открыть ту версию' });

        expect(spectator.query(VERSION_LINK)).toHaveExactTrimmedText('Открыть ту версию');
        expect(spectator.query(VERSION_LINK)).toHaveAttribute('href', '/articles/5/version/690');
    });

    it('should come up and take the focus', () => {
        create();
        Element.prototype.scrollIntoView = jest.fn();

        spectator.component.bringUp();

        expect(spectator.element.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
        expect(spectator.element).toBeFocused();
    });

    it('should offer no profile for a writer without a name', () => {
        create({ author: '' });

        expect(spectator.query('[data-testid="user-link"]')).toBeNull();
    });

    it('should offer to delete only what the API allows', () => {
        create({ allowed: [] });
        expect(spectator.query(DELETE)).toBeNull();

        create({ allowed: ['delete'] });
        expect(spectator.query(DELETE)).toBeTruthy();
    });

    it('should ask on the card before it deletes', () => {
        create({ allowed: ['delete'] });

        spectator.click(DELETE);
        expect(spectator.query(QUESTION)).toHaveExactTrimmedText(
            'Удалить замечание совсем? На него ещё никто не ответил.',
        );
        expect(deleted).not.toHaveBeenCalled();

        spectator.click(CONFIRM);
        expect(deleted).toHaveBeenCalledTimes(1);
    });

    it('should take the question back', () => {
        create({ allowed: ['delete'] });
        spectator.click(DELETE);

        spectator.click(CANCEL);

        expect(spectator.query(QUESTION)).toBeNull();
        expect(spectator.query(DELETE)).toBeTruthy();
        expect(deleted).not.toHaveBeenCalled();
    });

    it('should wait for the answer and say why the remark stays', () => {
        create({ allowed: ['delete'] });
        spectator.click(DELETE);

        spectator.setInput('deletion', { isSending: true });
        expect(spectator.query(CONFIRM)).toBeDisabled();
        expect(spectator.query(CANCEL)).toBeDisabled();

        spectator.setInput('deletion', { isSending: false, refusal: 'Не удалось удалить замечание.' });
        expect(spectator.query(REFUSAL)).toHaveExactTrimmedText('Не удалось удалить замечание.');
        expect(spectator.query(CONFIRM)).not.toBeDisabled();
    });

    it('should still say why once the remark may no longer be deleted', () => {
        create({ allowed: ['delete'] });
        spectator.click(DELETE);

        spectator.setInput('remark', createRemark({ allowed: [] }));
        spectator.setInput('deletion', { isSending: false, refusal: 'По этой правке уже принято решение.' });

        expect(spectator.query(QUESTION)).toBeNull();
        expect(spectator.query(REFUSAL)).toHaveExactTrimmedText('По этой правке уже принято решение.');
    });
});
