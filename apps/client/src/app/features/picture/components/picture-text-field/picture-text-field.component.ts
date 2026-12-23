import { TEXT_MAX_LENGTH } from '../../constants/picture.constants';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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
    readonly control = input.required<FormControl<string>>();
    readonly label = input.required<string>();
    readonly testId = input.required<string>();
    readonly tooShortMessage = input('');
    readonly isOptional = input(false);
    readonly rows = input(2);

    protected readonly maxLength = TEXT_MAX_LENGTH;
}
