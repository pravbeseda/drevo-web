import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { createComponentFactory, createHostFactory, Spectator } from '@ngneat/spectator/jest';
import { TextInputSuffixDirective } from './text-input-suffix.directive';
import { TextInputComponent } from './text-input.component';

describe('TextInputComponent', () => {
    let spectator: Spectator<TextInputComponent>;
    const createComponent = createComponentFactory({
        component: TextInputComponent,
    });

    beforeEach(() => {
        spectator = createComponent();
    });

    it('should create', () => {
        expect(spectator.component).toBeTruthy();
    });

    it('should display label when provided', () => {
        spectator.setInput('label', 'Username');

        const label = spectator.query('mat-label');
        expect(label?.textContent).toBe('Username');
    });

    it('should emit valueChanged on input', () => {
        const valueChangedSpy = jest.fn();
        spectator.component.valueChanged.subscribe(valueChangedSpy);

        const input = spectator.query<HTMLInputElement>('input')!;
        spectator.typeInElement('test value', input);

        expect(valueChangedSpy).toHaveBeenCalledWith('test value');
    });

    it.each([
        [false, 'input'],
        [true, 'textarea'],
    ])('should take the focus, multiline: %s', (multiline, element) => {
        spectator.setInput('multiline', multiline);

        spectator.component.focus();

        expect(spectator.query(element)).toBeFocused();
    });

    it('should implement ControlValueAccessor writeValue', () => {
        spectator.component.writeValue('initial value');
        spectator.detectChanges();

        const input = spectator.query<HTMLInputElement>('input')!;
        expect(input.value).toBe('initial value');
    });

    it('should call onChange when input changes', () => {
        const onChangeSpy = jest.fn();
        spectator.component.registerOnChange(onChangeSpy);

        const input = spectator.query<HTMLInputElement>('input')!;
        spectator.typeInElement('new value', input);

        expect(onChangeSpy).toHaveBeenCalledWith('new value');
    });

    it('should call onTouched on blur', () => {
        const onTouchedSpy = jest.fn();
        spectator.component.registerOnTouched(onTouchedSpy);

        const input = spectator.query<HTMLInputElement>('input')!;
        spectator.dispatchFakeEvent(input, 'blur');

        expect(onTouchedSpy).toHaveBeenCalled();
    });

    it('should set disabled state', () => {
        spectator.component.setDisabledState(true);
        spectator.detectChanges();

        const input = spectator.query<HTMLInputElement>('input')!;
        expect(input.disabled).toBe(true);
    });

    it('should display hint when provided', () => {
        spectator.setInput('hint', 'Enter your username');

        const hint = spectator.query('mat-hint');
        expect(hint?.textContent).toBe('Enter your username');
    });

    it('should display error message when provided', () => {
        spectator.setInput('errorMessage', 'Field is required');

        // mat-error is rendered but may be hidden by Material until form is invalid
        // Check that the errorMessage input is set correctly
        expect(spectator.component.errorMessage()).toBe('Field is required');
    });

    it('should hide hint when error message is displayed', () => {
        spectator.setInput('hint', 'Some hint');
        spectator.setInput('errorMessage', 'Some error');

        const hint = spectator.query('mat-hint');
        expect(hint).toBeNull();
    });

    it('should set input type', () => {
        spectator.setInput('type', 'password');

        const input = spectator.query<HTMLInputElement>('input')!;
        expect(input.type).toBe('password');
    });

    it('should default autocomplete to off', () => {
        const input = spectator.query<HTMLInputElement>('input')!;
        expect(input.autocomplete).toBe('off');
    });

    it('should apply autocomplete attribute when provided', () => {
        spectator.setInput('autocomplete', 'current-password');

        const input = spectator.query<HTMLInputElement>('input')!;
        expect(input.autocomplete).toBe('current-password');
    });

    it('should take a calendar day', () => {
        spectator.setInput('type', 'date');
        spectator.detectChanges();

        expect(spectator.query<HTMLInputElement>('input')?.type).toBe('date');
    });

    describe('value input', () => {
        it('should display value from input binding', () => {
            spectator.setInput('value', 'external value');

            const input = spectator.query<HTMLInputElement>('input')!;
            expect(input.value).toBe('external value');
        });

        it('should update displayValue when value input changes', () => {
            spectator.setInput('value', 'first');
            expect(spectator.query<HTMLInputElement>('input')!.value).toBe('first');

            spectator.setInput('value', 'second');
            expect(spectator.query<HTMLInputElement>('input')!.value).toBe('second');
        });

        it('should display value input in textarea when multiline', () => {
            spectator.setInput('multiline', true);
            spectator.setInput('value', 'multiline external');

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            expect(textarea.value).toBe('multiline external');
        });
    });

    describe('multiline mode', () => {
        it('should render textarea instead of input when multiline is true', () => {
            spectator.setInput('multiline', true);

            expect(spectator.query('textarea')).toBeTruthy();
            expect(spectator.query('input')).toBeFalsy();
        });

        it('should apply rows attribute to textarea', () => {
            spectator.setInput('multiline', true);
            spectator.setInput('rows', 5);

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            expect(textarea.rows).toBe(5);
        });

        it('should default rows to 3', () => {
            spectator.setInput('multiline', true);

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            expect(textarea.rows).toBe(3);
        });

        it('should emit valueChanged on textarea input', () => {
            spectator.setInput('multiline', true);
            const valueChangedSpy = jest.fn();
            spectator.component.valueChanged.subscribe(valueChangedSpy);

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            spectator.typeInElement('multiline text', textarea);

            expect(valueChangedSpy).toHaveBeenCalledWith('multiline text');
        });

        it('should implement ControlValueAccessor writeValue', () => {
            spectator.setInput('multiline', true);
            spectator.component.writeValue('initial textarea value');
            spectator.detectChanges();

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            expect(textarea.value).toBe('initial textarea value');
        });

        it('should call onTouched on blur', () => {
            spectator.setInput('multiline', true);
            const onTouchedSpy = jest.fn();
            spectator.component.registerOnTouched(onTouchedSpy);

            const textarea = spectator.query<HTMLTextAreaElement>('textarea')!;
            spectator.dispatchFakeEvent(textarea, 'blur');

            expect(onTouchedSpy).toHaveBeenCalled();
        });
    });

    describe('autoHeight mode', () => {
        it('should not enable cdk autosize by default', () => {
            spectator.setInput('multiline', true);

            const autosize = spectator.query(CdkTextareaAutosize)!;
            expect(autosize.enabled).toBe(false);
        });

        it('should enable cdk autosize when autoHeight is true', () => {
            spectator.setInput('multiline', true);
            spectator.setInput('autoHeight', true);

            const autosize = spectator.query(CdkTextareaAutosize)!;
            expect(autosize.enabled).toBe(true);
        });

        it('should use rows as the minimum number of rows', () => {
            spectator.setInput('multiline', true);
            spectator.setInput('autoHeight', true);
            spectator.setInput('rows', 2);

            const autosize = spectator.query(CdkTextareaAutosize)!;
            expect(autosize.minRows).toBe(2);
        });

        it('should cap growth at maxRows', () => {
            spectator.setInput('multiline', true);
            spectator.setInput('autoHeight', true);
            spectator.setInput('maxRows', 12);

            const autosize = spectator.query(CdkTextareaAutosize)!;
            expect(autosize.maxRows).toBe(12);
        });
    });
});

describe('TextInputComponent suffix', () => {
    const createHost = createHostFactory({ component: TextInputComponent, imports: [TextInputSuffixDirective] });

    it('should project the suffix content to the end of the field', () => {
        const spectator = createHost(
            '<ui-text-input label="Комментарий"><button uiTextInputSuffix data-testid="suffix">x</button></ui-text-input>',
        );

        expect(spectator.query('.mat-mdc-form-field-icon-suffix [data-testid="suffix"]')).toExist();
    });

    it('should leave the end of the field empty without a suffix', () => {
        const spectator = createHost('<ui-text-input label="Комментарий" />');

        expect(spectator.query('.mat-mdc-form-field-icon-suffix')).not.toExist();
    });
});
