import { TEXT_MAX_LENGTH, TITLE_MIN_LENGTH } from '../../constants/picture.constants';
import { trimmedLength } from '../../helpers/trimmed-length';
import { PictureDialogComponent } from '../picture-dialog/picture-dialog.component';
import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { PictureEdit } from '@drevo-web/shared';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';

export interface PictureEditDialogData {
    readonly heading: string;
    readonly confirmLabel: string;
    readonly previewUrl: string;
    readonly title: string;
    readonly source: string | undefined;
    readonly reason: string | undefined;
    /** A moderator's change is direct, so nobody reads a reason for it. */
    readonly asksReason: boolean;
}

@Component({
    selector: 'app-picture-edit-dialog',
    imports: [PictureDialogComponent, PictureTextFieldComponent],
    templateUrl: './picture-edit-dialog.component.html',
    styleUrl: './picture-edit-dialog.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureEditDialogComponent {
    private readonly modalData = inject<ModalData<PictureEditDialogData, PictureEdit>>(MODAL_DATA);

    protected readonly data = this.modalData.data;

    protected readonly form = new FormGroup({
        title: new FormControl(this.data.title, {
            nonNullable: true,
            validators: trimmedLength(TITLE_MIN_LENGTH, TEXT_MAX_LENGTH),
        }),
        source: new FormControl(this.data.source ?? '', {
            nonNullable: true,
            validators: trimmedLength(1, TEXT_MAX_LENGTH),
        }),
        reason: new FormControl(this.data.reason ?? '', {
            nonNullable: true,
            validators: trimmedLength(0, TEXT_MAX_LENGTH),
        }),
    });

    protected readonly titleTooShortMessage = `Минимум ${TITLE_MIN_LENGTH} символов`;

    confirm(): void {
        const { title, source, reason } = this.form.getRawValue();
        this.modalData.close({ title: title.trim(), source: source.trim(), reason: reason.trim() || undefined });
    }

    cancel(): void {
        this.modalData.close();
    }
}
