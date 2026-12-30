import { textControl } from '../../helpers/text-control';
import { PictureDialogComponent } from '../picture-dialog/picture-dialog.component';
import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PictureChangeErrors } from '@drevo-web/shared';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';

export interface PictureDeleteDialogData {
    /** Typed before a request that failed. */
    readonly reason: string | undefined;
    /** Why that request was refused. */
    readonly errors: PictureChangeErrors;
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

    protected readonly errors = this.modalData.data.errors;
    protected readonly reason = textControl(this.modalData.data.reason ?? '', 1, this.errors.reason);

    confirm(): void {
        this.modalData.close(this.reason.value.trim());
    }

    cancel(): void {
        this.modalData.close();
    }
}
