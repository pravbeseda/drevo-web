import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PendingText, pendingLabel, pendingTexts } from '../../../../shared/helpers/pending-changes';
import { SOURCE_MISSING_MESSAGE, TITLE_MIN_LENGTH, TITLE_TOO_SHORT_MESSAGE } from '../../constants/picture.constants';
import { requestedPicture } from '../../helpers/requested-picture';
import { showInvalidFields } from '../../helpers/show-invalid-fields';
import { textControl } from '../../helpers/text-control';
import { PendingAction, PendingDecision } from '../../models/pending.model';
import { PictureTextFieldComponent } from '../picture-text-field/picture-text-field.component';
import { ChangeDetectionStrategy, Component, computed, input, output, viewChildren } from '@angular/core';
import { FormControl } from '@angular/forms';
import { PictureDescription, PicturePending } from '@drevo-web/shared';
import { BannerComponent } from '@drevo-web/ui/banner';
import { ButtonComponent } from '@drevo-web/ui/button';
import { IconComponent } from '@drevo-web/ui/icon';

interface EditableText {
    readonly control: FormControl<string>;
    readonly tooShortMessage: string;
}

interface BannerText extends PendingText {
    readonly editable: EditableText | undefined;
}

@Component({
    selector: 'app-pending-banner',
    imports: [BannerComponent, ButtonComponent, IconComponent, PictureTextFieldComponent, UserLinkComponent],
    templateUrl: './pending-banner.component.html',
    styleUrl: './pending-banner.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingBannerComponent {
    private readonly fields = viewChildren(PictureTextFieldComponent);

    readonly pending = input.required<PicturePending>();
    readonly currentUserId = input.required<number | undefined>();
    readonly canModerate = input.required<boolean>();
    readonly isBusy = input(false);
    readonly action = output<PendingDecision>();
    readonly imageClick = output<PicturePending>();

    readonly isOwn = computed(() => this.pending().requester.id === this.currentUserId());
    protected readonly canDecide = computed(() => this.canModerate() && !this.isOwn());
    readonly pendingLabel = computed(() => pendingLabel(this.pending()));
    readonly hasNewImage = computed(() => this.pending().imageUrl !== undefined);

    /** A request stays as it was filed, while the picture in it may change: what is typed outlives that. */
    private readonly request = computed(() => this.pending(), { equal: (a, b) => a.id === b.id });
    private readonly controls = computed(() => {
        const { title, source } = requestedPicture(this.request());
        return {
            title: textControl(title, TITLE_MIN_LENGTH, undefined),
            source: textControl(source ?? '', 1, undefined),
        };
    });

    protected readonly texts = computed((): readonly BannerText[] => {
        const { title, source } = this.controls();
        const editable: Partial<Record<PendingText['key'], EditableText>> = this.canDecide()
            ? {
                  'new-title': { control: title, tooShortMessage: TITLE_TOO_SHORT_MESSAGE },
                  'new-source': { control: source, tooShortMessage: SOURCE_MISSING_MESSAGE },
              }
            : {};
        return pendingTexts(this.pending()).map(item => ({ ...item, editable: editable[item.key] }));
    });

    approve(): void {
        const correction = this.correction();
        if (correction && showInvalidFields(this.fields())) return;
        this.action.emit({ pending: this.pending(), action: 'approve', correction });
    }

    emitAction(action: Exclude<PendingAction, 'approve'>): void {
        this.action.emit({ pending: this.pending(), action });
    }

    emitImageClick(): void {
        this.imageClick.emit(this.pending());
    }

    private correction(): PictureDescription | undefined {
        const texts = this.texts();
        const newTitle = correctedText(texts, 'new-title');
        const newSource = correctedText(texts, 'new-source');
        if (newTitle === undefined && newSource === undefined) return undefined;

        // A text that is not shown is the picture's own, which may be another by now than when the page opened.
        const current = requestedPicture(this.pending());
        return { title: newTitle ?? current.title, source: newSource ?? current.source ?? '' };
    }
}

function correctedText(texts: readonly BannerText[], key: PendingText['key']): string | undefined {
    const control = texts.find(text => text.key === key)?.editable?.control;
    const typed = control?.value.trim();
    return typed === control?.defaultValue.trim() ? undefined : typed;
}
