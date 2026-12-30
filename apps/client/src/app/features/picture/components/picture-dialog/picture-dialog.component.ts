import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, contentChildren, input, output } from '@angular/core';
import { ButtonAccent, ButtonComponent } from '@drevo-web/ui/button';
import { ScrollbarDirective } from '@drevo-web/ui/scrollbar';

/**
 * The frame of a picture's dialogs: the content scrolls, the buttons stay in sight.
 * It confirms only once every text field inside is valid.
 */
@Component({
    selector: 'app-picture-dialog',
    imports: [ButtonComponent, ScrollbarDirective],
    templateUrl: './picture-dialog.component.html',
    styleUrl: './picture-dialog.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureDialogComponent {
    readonly heading = input.required<string>();
    readonly confirmLabel = input.required<string>();
    readonly testId = input.required<string>();
    readonly accent = input<ButtonAccent>('primary');
    /** Why the last try was refused, when no field answers for it. */
    readonly error = input<string | undefined>(undefined);

    readonly confirmed = output();
    readonly cancelled = output();

    private readonly fields = contentChildren(PictureTextFieldComponent);

    protected confirm(): void {
        const invalidFields = this.fields().filter(field => field.control().invalid);
        if (invalidFields.length === 0) {
            this.confirmed.emit();
            return;
        }
        invalidFields.forEach(field => field.showError());
        invalidFields[0].focus();
    }
}
