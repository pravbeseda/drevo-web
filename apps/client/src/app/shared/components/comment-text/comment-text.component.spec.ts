import { CommentTextComponent } from './comment-text.component';
import { createComponentFactory } from '@ngneat/spectator/jest';

describe('CommentTextComponent', () => {
    const createComponent = createComponentFactory(CommentTextComponent);

    it('should show the text as it was written, without a space of its own around a link', () => {
        const spectator = createComponent({ props: { text: 'Сверьте (https://example.com/a),\nпожалуйста.' } });

        expect(spectator.element.textContent).toBe('Сверьте (https://example.com/a),\nпожалуйста.');
    });

    it('should open a link safely in a new tab', () => {
        const spectator = createComponent({ props: { text: 'https://example.com/a' } });

        const link = spectator.query('a');
        expect(link).toHaveAttribute('href', 'https://example.com/a');
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    });

    it('should not read markup in the text', () => {
        const spectator = createComponent({ props: { text: '<b>жирный</b>' } });

        expect(spectator.query('b')).toBeNull();
        expect(spectator.element.textContent).toBe('<b>жирный</b>');
    });
});
