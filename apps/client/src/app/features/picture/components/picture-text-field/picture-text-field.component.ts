import { TEXT_MAX_LENGTH } from '../../constants/picture.constants';
import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    ElementRef,
    inject,
    input,
    viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/** One text of a picture. Its control is validated with `trimmedLength`. */
@Component({
    selector: 'app-picture-text-field',
    imports: [ReactiveFormsModule],
    templateUrl: './picture-text-field.component.html',
    styleUrl: './picture-text-field.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureTextFieldComponent {
    private readonly changeDetector = inject(ChangeDetectorRef);
    private readonly textArea = viewChild.required<ElementRef<HTMLTextAreaElement>>('textArea');

    readonly control = input.required<FormControl<string>>();
    readonly label = input.required<string>();
    readonly testId = input.required<string>();
    readonly tooShortMessage = input<string>('');
    readonly isOptional = input<boolean>(false);
    readonly rows = input<number>(2);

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
