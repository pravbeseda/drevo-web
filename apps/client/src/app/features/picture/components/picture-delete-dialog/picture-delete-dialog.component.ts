import { TEXT_MAX_LENGTH } from '../../constants/picture.constants';
import { trimmedLength } from '../../helpers/trimmed-length';
import { PictureDialogComponent } from '../picture-dialog/picture-dialog.component';
import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl } from '@angular/forms';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';

export interface PictureDeleteDialogData {
    /** Typed before a request that failed. */
    readonly reason: string | undefined;
}

/** Asks a non-moderator why a picture should be deleted; closes with the reason. */
@Component({
    selector: 'app-picture-delete-dialog',
    imports: [PictureDialogComponent, PictureTextFieldComponent],
    templateUrl: './picture-delete-dialog.component.html',
    styleUrl: './picture-delete-dialog.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureDeleteDialogComponent {
    private readonly modalData = inject<ModalData<PictureDeleteDialogData, string>>(MODAL_DATA);

    protected readonly reason = new FormControl(this.modalData.data.reason ?? '', {
        nonNullable: true,
        validators: trimmedLength(1, TEXT_MAX_LENGTH),
    });

    confirm(): void {
        this.modalData.close(this.reason.value.trim());
    }

    cancel(): void {
        this.modalData.close();
    }
}
