import { PictureTextFieldComponent } from '../components/picture-text-field/picture-text-field.component';

/** Shows what is wrong with each text and takes the reader to the first; false when every one is valid. */
export function showInvalidFields(fields: readonly PictureTextFieldComponent[]): boolean {
    const invalidFields = fields.filter(field => field.control().invalid);
    invalidFields.forEach(field => field.showError());
    invalidFields.at(0)?.focus();
    return invalidFields.length > 0;
}
