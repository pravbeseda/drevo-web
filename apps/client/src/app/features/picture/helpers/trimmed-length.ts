import { ValidatorFn } from '@angular/forms';

/** The API trims a text before it checks the length, so blanks must not count here either. */
export function trimmedLength(min: number, max: number): ValidatorFn {
    return control => {
        const { length } = String(control.value).trim();
        if (length < min) return { tooShort: true };
        if (length > max) return { tooLong: true };
        // eslint-disable-next-line no-null/no-null
        return null;
    };
}
