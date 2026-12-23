import { ValidatorFn } from '@angular/forms';

/** Measures a text as the API does: trimmed, and in code points, where `.length` takes an emoji for two. */
export function trimmedLength(min: number, max: number): ValidatorFn {
    return control => {
        const { length } = Array.from(String(control.value).trim());
        if (length < min) return { tooShort: true };
        if (length > max) return { tooLong: true };
        // eslint-disable-next-line no-null/no-null
        return null;
    };
}
