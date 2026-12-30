import { textControl } from './text-control';

describe('textControl', () => {
    describe('of a text the API refused', () => {
        it('should say so from the start, also once a field has taken the control', () => {
            const control = textControl('Кремль', 5, 'Мало');
            // What a form field does to the control it is given.
            control.updateValueAndValidity();

            expect(control.dirty).toBe(true);
            expect(control.getError('refused')).toBe('Мало');
        });

        it('should not take blanks around the text for a change', () => {
            const control = textControl('Кремль', 5, 'Мало');

            control.setValue(' Кремль ');

            expect(control.getError('refused')).toBe('Мало');
        });

        it('should take another text, still within the limits', () => {
            const control = textControl('Кремль', 5, 'Мало');

            control.setValue('Кремль зимой');
            expect(control.valid).toBe(true);

            control.setValue('К');
            expect(control.errors).toEqual({ tooShort: true });
        });
    });

    it('should complain of nothing without a refusal', () => {
        const control = textControl('Кремль', 5, undefined);

        expect(control.dirty).toBe(false);
        expect(control.valid).toBe(true);
    });
});
