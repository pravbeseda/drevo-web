import { AvatarComponent } from '../avatar/avatar.component';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';

@Component({
    selector: 'ui-icon-button',
    imports: [AvatarComponent, MatIconButton, MatIcon, MatTooltip, NgTemplateOutlet, RouterLink],
    templateUrl: './icon-button.component.html',
    styleUrl: './icon-button.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[attr.aria-label]': 'null',
    },
})
export class IconButtonComponent {
    readonly icon = input.required<string>();
    /** A person's name: their avatar takes the place of the icon, which stays for an empty name. */
    readonly avatar = input<string>();
    readonly label = input('');
    /** Names the control without the tooltip `label` brings; wins over `label`. */
    readonly ariaLabel = input<string>(undefined, { alias: 'aria-label' });
    readonly disabled = input(false);
    readonly link = input<string | readonly (string | number)[]>();
    /**
     * Lands on the native button or anchor, not on this host: a consumer test
     * clicks the control, and the host is not the clickable element.
     */
    readonly testId = input<string>();

    readonly clicked = output();

    onClick(): void {
        this.clicked.emit();
    }
}
