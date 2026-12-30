import { TEXT_MAX_LENGTH } from '../constants/picture.constants';
import { trimmedLength } from './trimmed-length';
import { FormControl, ValidatorFn } from '@angular/forms';

/** One text of a picture. What the API said of it stands under the field until the text is another one. */
export function textControl(text: string, minLength: number, refusal: string | undefined): FormControl<string> {
    const limits = trimmedLength(minLength, TEXT_MAX_LENGTH);
    if (refusal === undefined) return new FormControl(text, { nonNullable: true, validators: limits });

    const control = new FormControl(text, { nonNullable: true, validators: [limits, notRefused(text, refusal)] });
    control.markAsDirty();
    return control;
}

/** A validator, not `setErrors`: the field validates its control again as it takes it, and would drop the message. */
function notRefused(text: string, refusal: string): ValidatorFn {
    // eslint-disable-next-line no-null/no-null
    return control => (String(control.value).trim() === text ? { refused: refusal } : null);
}
