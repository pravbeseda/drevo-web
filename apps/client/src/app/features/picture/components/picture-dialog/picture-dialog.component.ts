import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonAccent, ButtonComponent } from '@drevo-web/ui/button';
import { ScrollbarDirective } from '@drevo-web/ui/scrollbar';

/** The frame of a picture's dialogs: the content scrolls, the buttons stay in sight. */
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
    readonly canConfirm = input.required<boolean>();
    readonly testId = input.required<string>();
    readonly accent = input<ButtonAccent>('primary');

    readonly confirmed = output();
    readonly cancelled = output();
}
