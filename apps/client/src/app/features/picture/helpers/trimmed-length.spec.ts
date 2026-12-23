import { trimmedLength } from './trimmed-length';
import { FormControl } from '@angular/forms';

describe('trimmedLength', () => {
    const validate = trimmedLength(5, 10);

    it('should accept a text within the limits', () => {
        expect(validate(new FormControl('12345'))).toBeNull();
        expect(validate(new FormControl('1234567890'))).toBeNull();
    });

    it('should call a text short by what is left after trimming', () => {
        expect(validate(new FormControl('  1234  '))).toEqual({ tooShort: true });
    });

    it('should call a text long by what is left after trimming', () => {
        expect(validate(new FormControl('  1234567890  '))).toBeNull();
        expect(validate(new FormControl('12345678901'))).toEqual({ tooLong: true });
    });

    it('should count characters as the API does, an emoji as one', () => {
        expect(validate(new FormControl('123456789📷'))).toBeNull();
        expect(validate(new FormControl('123📷'))).toEqual({ tooShort: true });
    });

    it('should refuse blanks when a text is required, and accept them when it is not', () => {
        expect(trimmedLength(1, 10)(new FormControl(' \n '))).toEqual({ tooShort: true });
        expect(trimmedLength(0, 10)(new FormControl(' \n '))).toBeNull();
    });
});
