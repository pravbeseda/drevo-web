import { linkifyComment } from './comment-linkify';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** What a person wrote in a plain field: its lines kept and its web addresses made links. */
@Component({
    selector: 'app-comment-text',
    templateUrl: './comment-text.component.html',
    styleUrl: './comment-text.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentTextComponent {
    readonly text = input.required<string>();

    protected readonly segments = computed(() => linkifyComment(this.text()));
}
