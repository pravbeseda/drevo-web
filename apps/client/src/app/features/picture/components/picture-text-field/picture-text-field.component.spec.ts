import { textControl } from '../../helpers/text-control';
import { trimmedLength } from '../../helpers/trimmed-length';
import { PictureTextFieldComponent } from './picture-text-field.component';
import { FormControl } from '@angular/forms';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

describe('PictureTextFieldComponent', () => {
    let spectator: Spectator<PictureTextFieldComponent>;

    const createComponent = createComponentFactory(PictureTextFieldComponent);
    const input = '[data-testid="field"]';
    const error = '[data-testid="field-error"]';

    function setup(isOptional = false): FormControl<string> {
        const control = new FormControl('Открытка', { nonNullable: true, validators: trimmedLength(1, 500) });
        spectator = createComponent({
            props: { control, label: 'Источник', tooShortMessage: 'Укажите источник', testId: 'field', isOptional },
        });
        return control;
    }

    it('should tie the label to the text area', () => {
        setup();

        expect(spectator.query<HTMLTextAreaElement>(input)?.labels?.[0]).toHaveText('Источник');
        expect(spectator.query<HTMLTextAreaElement>(input)).toHaveValue('Открытка');
    });

    it('should say when the text is optional', () => {
        setup(true);

        expect(spectator.query<HTMLTextAreaElement>(input)?.labels?.[0]).toHaveText('необязательно');
    });

    it('should write what is typed to the control', () => {
        const control = setup();

        spectator.typeInElement('Архив музея', input);

        expect(control.value).toBe('Архив музея');
    });

    it('should explain a text that is too short', () => {
        setup();

        spectator.typeInElement('  ', input);

        expect(spectator.query(error)).toHaveExactTrimmedText('Укажите источник');
        expect(spectator.query(input)).toHaveAttribute('aria-invalid', 'true');
        expect(spectator.query(input)).toHaveAttribute('aria-describedby', spectator.query(error)?.id);
    });

    it('should explain a text that is too long', () => {
        setup();

        spectator.typeInElement('я'.repeat(501), input);

        expect(spectator.query(error)).toHaveExactTrimmedText('Максимум 500 символов');
    });

    it('should repeat what the API said of the text until it is another one', () => {
        spectator = createComponent({
            props: {
                control: textControl('Открытка', 1, 'Укажите архив'),
                label: 'Источник',
                tooShortMessage: 'Укажите источник',
                testId: 'field',
            },
        });
        expect(spectator.query(error)).toHaveExactTrimmedText('Укажите архив');

        spectator.typeInElement('Архив музея', input);
        expect(spectator.query(error)).toBeNull();

        spectator.typeInElement(' ', input);
        expect(spectator.query(error)).toHaveExactTrimmedText('Укажите источник');
    });

    it('should take an id of its own where the same field stands on the page twice', () => {
        setup();
        spectator.setInput('fieldId', 'field-7');

        spectator.typeInElement(' ', input);

        expect(spectator.query<HTMLTextAreaElement>(input)?.labels?.[0]).toHaveText('Источник');
        expect(spectator.query(input)).toHaveId('field-7');
        expect(spectator.query(error)).toHaveId('field-7-error');
        expect(spectator.query(input)).toHaveAttribute('aria-describedby', 'field-7-error');
    });

    it('should take no typing while it is read-only', () => {
        setup();
        expect(spectator.query<HTMLTextAreaElement>(input)?.readOnly).toBe(false);

        spectator.setInput('isReadonly', true);

        expect(spectator.query<HTMLTextAreaElement>(input)?.readOnly).toBe(true);
    });

    it('should not complain before the reader types', () => {
        const control = setup();
        control.setValue('');
        spectator.detectComponentChanges();

        expect(spectator.query(error)).toBeNull();
    });
});
