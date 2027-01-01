import { TEXT_MAX_LENGTH } from '../../constants/picture.constants';
import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    computed,
    ElementRef,
    inject,
    input,
    viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/** An `inline` field stands among texts to read: it is as high as its own text and never scrolls. */
type TextFieldAppearance = 'form' | 'inline';

/** One text of a picture. Its control is a `textControl`. */
@Component({
    selector: 'app-picture-text-field',
    imports: [ReactiveFormsModule],
    templateUrl: './picture-text-field.component.html',
    styleUrl: './picture-text-field.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.appearance-inline]': 'appearance() === "inline"',
    },
})
export class PictureTextFieldComponent {
    private readonly changeDetector = inject(ChangeDetectorRef);
    private readonly textArea = viewChild.required<ElementRef<HTMLTextAreaElement>>('textArea');

    readonly control = input.required<FormControl<string>>();
    readonly label = input.required<string>();
    readonly testId = input.required<string>();
    /** For a field that stands on the page more than once; the test id serves otherwise. */
    readonly fieldId = input<string | undefined>(undefined);
    readonly appearance = input<TextFieldAppearance>('form');
    readonly tooShortMessage = input<string>('');
    readonly isOptional = input<boolean>(false);
    readonly isReadonly = input<boolean>(false);
    readonly rows = input<number>(2);

    protected readonly id = computed(() => this.fieldId() ?? this.testId());
    protected readonly maxLength = TEXT_MAX_LENGTH;

    /** Shows what is wrong with a text nobody has typed in yet. */
    showError(): void {
        this.control().markAsDirty();
        this.changeDetector.markForCheck();
    }

    focus(): void {
        this.textArea().nativeElement.focus();
    }
}
