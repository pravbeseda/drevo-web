import { SOURCE_MISSING_MESSAGE, TITLE_MIN_LENGTH, TITLE_TOO_SHORT_MESSAGE } from '../../constants/picture.constants';
import { textControl } from '../../helpers/text-control';
import { PictureDialogComponent } from '../picture-dialog/picture-dialog.component';
import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { PictureChangeErrors, PictureEdit } from '@drevo-web/shared';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';

export interface PictureEditDialogData {
    readonly heading: string;
    readonly confirmLabel: string;
    readonly previewUrl: string;
    readonly title: string;
    readonly source: string | undefined;
    readonly reason: string | undefined;
    /** Nobody reads a reason for a change made at once. */
    readonly asksReason: boolean;
    /** Why the last try was refused. */
    readonly errors: PictureChangeErrors;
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
        title: textControl(this.data.title, TITLE_MIN_LENGTH, this.data.errors.title),
        source: textControl(this.data.source ?? '', 1, this.data.errors.source),
        reason: textControl(this.data.reason ?? '', 0, this.data.errors.reason),
    });

    protected readonly titleTooShortMessage = TITLE_TOO_SHORT_MESSAGE;
    protected readonly sourceMissingMessage = SOURCE_MISSING_MESSAGE;

    confirm(): void {
        const { title, source, reason } = this.form.getRawValue();
        this.modalData.close({ title: title.trim(), source: source.trim(), reason: reason.trim() || undefined });
    }

    cancel(): void {
        this.modalData.close();
    }
}
