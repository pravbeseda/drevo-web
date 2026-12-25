import { FORUM_SEND_KEY } from '../../helpers/forum-editor-extensions';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { WINDOW } from '@drevo-web/core';
import { formatKeyBinding, isMacPlatform } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';

/**
 * The bar under a forum editor: attaching on the left, not yet available, the
 * host's own tools after it, and sending on the right with its shortcut.
 */
@Component({
    selector: 'app-forum-send-bar',
    imports: [ButtonComponent, IconButtonComponent],
    templateUrl: './forum-send-bar.component.html',
    styleUrl: './forum-send-bar.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumSendBarComponent {
    readonly disabled = input<boolean>(false);
    readonly loading = input<boolean>(false);
    /** What the button does, in its own words. */
    readonly action = input<string>('Отправить');

    readonly send = output();

    private readonly sendKey = formatKeyBinding(FORUM_SEND_KEY, isMacPlatform(inject(WINDOW)));
    protected readonly hint = computed(() => `${this.sendKey} — ${this.action().toLowerCase()}`);
}
