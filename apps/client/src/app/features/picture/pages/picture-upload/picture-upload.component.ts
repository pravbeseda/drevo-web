import { isChunkLoadError } from '../../../../services/app-update/is-chunk-load-error';
import { PictureService } from '../../../../services/pictures/picture.service';
import { PictureTextFieldComponent } from '../../components/picture-text-field/picture-text-field.component';
import { SOURCE_MISSING_MESSAGE, TITLE_MIN_LENGTH, TITLE_TOO_SHORT_MESSAGE } from '../../constants/picture.constants';
import { pictureFileError } from '../../helpers/picture-file';
import { showInvalidFields } from '../../helpers/show-invalid-fields';
import { textControl } from '../../helpers/text-control';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    ElementRef,
    inject,
    Injector,
    signal,
    viewChild,
    viewChildren,
} from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { Router } from '@angular/router';
import { LoggerService, NotificationService, WINDOW } from '@drevo-web/core';
import { PictureDescription, PictureUploadErrors, PictureUploadOutcome } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { IconComponent } from '@drevo-web/ui/icon';

interface ChosenFile {
    readonly file: File;
    readonly previewUrl: string;
}

type DescriptionForm = FormGroup<{ title: FormControl<string>; source: FormControl<string> }>;

const NO_ERRORS: PictureUploadErrors = { title: undefined, source: undefined, file: undefined, other: undefined };

function createForm({ title, source }: PictureDescription, errors: PictureUploadErrors): DescriptionForm {
    return new FormGroup({
        title: textControl(title, TITLE_MIN_LENGTH, errors.title),
        source: textControl(source, 1, errors.source),
    });
}

/** Whether something the reader drags is a file, not a text on its way to a field. */
function carriesFiles({ dataTransfer }: DragEvent): boolean {
    return dataTransfer?.types.includes('Files') ?? false;
}

/** The form that adds a picture. A file may be dropped anywhere in the window. */
@Component({
    selector: 'app-picture-upload',
    imports: [ButtonComponent, IconComponent, PictureTextFieldComponent],
    templateUrl: './picture-upload.component.html',
    styleUrl: './picture-upload.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '(window:dragover)': 'onDragOver($event)',
        '(window:drop)': 'onDrop($event)',
    },
})
export class PictureUploadComponent {
    private readonly pictureService = inject(PictureService);
    private readonly notification = inject(NotificationService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    private readonly injector = inject(Injector);
    private readonly window = inject(WINDOW);
    private readonly logger = inject(LoggerService).withContext('PictureUpload');

    private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
    private readonly textFields = viewChildren(PictureTextFieldComponent);

    private readonly _chosen = signal<ChosenFile | undefined>(undefined);
    private readonly _form = signal(createForm({ title: '', source: '' }, NO_ERRORS));
    private readonly _fileError = signal<string | undefined>(undefined);
    private readonly _error = signal<string | undefined>(undefined);
    /** Stays on after a success: until the new picture's page opens, another try would add the picture again. */
    private readonly _isSending = signal(false);

    protected readonly previewUrl = computed(() => this._chosen()?.previewUrl);
    protected readonly form = this._form.asReadonly();
    protected readonly fileError = this._fileError.asReadonly();
    /** Why the last try was refused, when no field answers for it. */
    protected readonly error = this._error.asReadonly();
    protected readonly isSending = this._isSending.asReadonly();

    protected readonly titleTooShortMessage = TITLE_TOO_SHORT_MESSAGE;
    protected readonly sourceMissingMessage = SOURCE_MISSING_MESSAGE;

    constructor() {
        this.destroyRef.onDestroy(() => this.releasePreview());
    }

    protected onFileSelected(): void {
        const input = this.fileInput().nativeElement;
        const files = Array.from(input.files ?? []);
        // Reset input so the same file can be re-selected
        input.value = '';
        this.choose(files);
    }

    /** Without it the browser would open a dropped file in place of the form. */
    protected onDragOver(event: DragEvent): void {
        if (carriesFiles(event)) event.preventDefault();
    }

    protected onDrop(event: DragEvent): void {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        if (!this._isSending()) this.choose(Array.from(event.dataTransfer?.files ?? []));
    }

    protected submit(): void {
        const chosen = this._chosen();
        const hasInvalidTexts = showInvalidFields(this.textFields());
        if (!chosen) {
            this._fileError.update(error => error ?? 'Выберите файл');
            this.fileInput().nativeElement.focus();
            return;
        }
        if (hasInvalidTexts) return;

        this.send(chosen.file);
    }

    private choose(files: readonly File[]): void {
        const file = files.at(0);
        if (!file) return;

        const error = files.length > 1 ? 'Загружайте по одной иллюстрации' : pictureFileError(file);
        this.releasePreview();
        this._chosen.set(error ? undefined : { file, previewUrl: URL.createObjectURL(file) });
        this._fileError.set(error);
    }

    private releasePreview(): void {
        const url = this.previewUrl();
        if (url) URL.revokeObjectURL(url);
    }

    private send(file: File): void {
        const form = this._form();
        const { title, source } = form.getRawValue();
        const texts: PictureDescription = { title: title.trim(), source: source.trim() };

        form.disable();
        this._isSending.set(true);
        this._fileError.set(undefined);
        this._error.set(undefined);
        this.pictureService
            .uploadPicture(file, texts)
            // Not tied to the life of the page, which would cancel the upload.
            .subscribe({
                next: outcome => this.applyOutcome(outcome, texts),
                error: (error: unknown) => {
                    this.logger.error('Failed to upload a picture', error);
                    this.notification.error('Не удалось загрузить иллюстрацию');
                    form.enable();
                    this._isSending.set(false);
                },
            });
    }

    private applyOutcome(outcome: PictureUploadOutcome, texts: PictureDescription): void {
        if (outcome.status === 'refused') {
            this.applyRefusal(outcome.errors, texts);
            return;
        }

        const { id } = outcome.picture;
        this.logger.info('Picture uploaded', { id });
        this.notification.success('Иллюстрация загружена');
        if (!this.isLeft()) this.openPicture(id);
    }

    /** Opens the picture in place of the form, so that Back leads to where the reader came from. */
    private openPicture(id: number): void {
        const commands = ['/pictures', id];
        this.router.navigate(commands, { replaceUrl: true }).catch((error: unknown) => {
            // Most often the code of that page is gone after a release. The form has nothing left to do.
            this.logger.error('Failed to open the new picture, loading its page anew', error, {
                alreadyReported: isChunkLoadError(error),
            });
            this.window?.location.replace(this.router.serializeUrl(this.router.createUrlTree(commands)));
        });
    }

    private applyRefusal(errors: PictureUploadErrors, texts: PictureDescription): void {
        this.logger.warn('Picture refused', { errors });
        if (this.isLeft()) {
            const reason = errors.file ?? errors.title ?? errors.source ?? errors.other;
            this.notification.error(`Иллюстрация не загружена: ${reason}`);
        }
        if (this.destroyRef.destroyed) return;

        this._form.set(createForm(texts, errors));
        this._fileError.set(errors.file);
        this._error.set(errors.other);
        this._isSending.set(false);
        afterNextRender(() => showInvalidFields(this.textFields()), { injector: this.injector });
    }

    /** The page is still there while the one the reader goes to is loading. */
    private isLeft(): boolean {
        return this.destroyRef.destroyed || !!this.router.currentNavigation();
    }
}
