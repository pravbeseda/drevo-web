import { PictureService } from '../../../../services/pictures/picture.service';
import { PictureUploadComponent } from './picture-upload.component';
import { provideRouter, Router } from '@angular/router';
import { LoggerService, NotificationService, WINDOW } from '@drevo-web/core';
import { mockLoggerProvider, MockLoggerService } from '@drevo-web/core/testing';
import { Picture, PictureUploadErrors, PictureUploadOutcome } from '@drevo-web/shared';
import { createComponentFactory, mockProvider, Spectator, SpyObject } from '@ngneat/spectator/jest';
import { NEVER, of, Subject, throwError } from 'rxjs';

const PICTURE: Picture = {
    id: 777,
    title: 'Храм в Кижах',
    source: 'Архив музея',
    user: 'Иван Иванов',
    date: new Date('2026-12-30T12:00:00Z'),
    width: 800,
    height: 600,
    imageUrl: '/images/001/000777.jpg?v=1',
    thumbnailUrl: '/images/thumbs/001/000777.jpg?v=1',
    canEdit: true,
};

const NO_ERRORS: PictureUploadErrors = { title: undefined, source: undefined, file: undefined, other: undefined };

function createPhoto(name = 'photo.jpg', type = 'image/jpeg'): File {
    return new File(['jpeg'], name, { type });
}

function refused(errors: Partial<PictureUploadErrors>): PictureUploadOutcome {
    return { status: 'refused', errors: { ...NO_ERRORS, ...errors } };
}

describe('PictureUploadComponent', () => {
    let spectator: Spectator<PictureUploadComponent>;
    let pictureService: jest.Mocked<PictureService>;
    let notification: SpyObject<NotificationService>;
    let navigate: jest.SpyInstance;
    const replaceLocation = jest.fn();

    const createComponent = createComponentFactory({
        component: PictureUploadComponent,
        providers: [
            // A page that takes its time to open.
            provideRouter([{ path: 'slow', resolve: { data: () => NEVER }, children: [] }]),
            mockLoggerProvider(),
            mockProvider(PictureService),
            mockProvider(NotificationService),
            { provide: WINDOW, useValue: { location: { replace: replaceLocation } } },
        ],
    });

    beforeEach(() => {
        let created = 0;
        URL.createObjectURL = jest.fn(() => `blob:preview-${++created}`);
        URL.revokeObjectURL = jest.fn();
        replaceLocation.mockClear();
        spectator = createComponent();
        pictureService = spectator.inject(PictureService);
        notification = spectator.inject(NotificationService);
        navigate = jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
    });

    const testId = (id: string): string => `[data-testid="picture-upload-${id}"]`;
    const textArea = (id: 'title' | 'source'): HTMLTextAreaElement =>
        spectator.query<HTMLTextAreaElement>(testId(id)) as HTMLTextAreaElement;
    const fileInput = (): HTMLInputElement => spectator.query<HTMLInputElement>(testId('file')) as HTMLInputElement;
    const preview = (): HTMLImageElement | null => spectator.query<HTMLImageElement>(testId('preview'));

    function selectFile(file: File): void {
        Object.defineProperty(fileInput(), 'files', { value: [file], configurable: true });
        spectator.dispatchFakeEvent(fileInput(), 'change');
    }

    function drag(type: 'dragover' | 'drop', dataTransfer: object): Event {
        const event = Object.assign(new Event(type, { cancelable: true }), { dataTransfer });
        window.dispatchEvent(event);
        spectator.detectChanges();
        return event;
    }

    function dropFiles(...files: readonly File[]): Event {
        return drag('drop', { types: ['Files'], files });
    }

    function submit(): void {
        spectator.click(testId('submit'));
    }

    function fillIn(): File {
        const file = createPhoto();
        selectFile(file);
        spectator.typeInElement('  Храм в Кижах ', testId('title'));
        spectator.typeInElement('Архив музея\n', testId('source'));
        return file;
    }

    describe('the file', () => {
        it('should tell the requirements before one is chosen', () => {
            expect(spectator.query(testId('drop-zone'))).toHaveText('JPEG, не больше 500 КБ');
            expect(preview()).not.toExist();
        });

        it('should show the chosen one', () => {
            const file = createPhoto();

            selectFile(file);

            expect(URL.createObjectURL).toHaveBeenCalledWith(file);
            expect(preview()?.getAttribute('src')).toBe('blob:preview-1');
        });

        it('should let the same one be chosen again', () => {
            const reset = jest.fn();
            Object.defineProperty(fileInput(), 'value', { set: reset, configurable: true });

            selectFile(createPhoto());

            expect(reset).toHaveBeenCalledWith('');
        });

        it('should keep the chosen one when the choice is cancelled', () => {
            selectFile(createPhoto());

            Object.defineProperty(fileInput(), 'files', { value: [], configurable: true });
            spectator.dispatchFakeEvent(fileInput(), 'change');

            expect(preview()?.getAttribute('src')).toBe('blob:preview-1');
        });

        it('should let go of the preview another one replaces', () => {
            selectFile(createPhoto());
            selectFile(createPhoto('other.jpg'));

            expect(preview()?.getAttribute('src')).toBe('blob:preview-2');
            expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
            expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        });

        it('should let go of the preview with the page', () => {
            selectFile(createPhoto());

            spectator.fixture.destroy();

            expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
        });

        it('should drop the chosen one for one that cannot be sent, and say why', () => {
            selectFile(createPhoto());

            selectFile(createPhoto('photo.png', 'image/png'));

            expect(spectator.query(testId('file-error'))).toHaveText('Допустимый формат — только JPEG');
            expect(fileInput().getAttribute('aria-invalid')).toBe('true');
            expect(fileInput().getAttribute('aria-describedby')).toBe(spectator.query(testId('file-error'))?.id);
            expect(preview()).not.toExist();
            expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
        });

        it('should take back the message once a good one is chosen', () => {
            selectFile(createPhoto('photo.png', 'image/png'));

            selectFile(createPhoto());

            expect(spectator.query(testId('file-error'))).not.toExist();
        });
    });

    describe('a drop', () => {
        it('should choose the file, wherever on the page it lands', () => {
            const event = dropFiles(createPhoto());

            expect(preview()).toExist();
            expect(event.defaultPrevented).toBe(true);
        });

        it('should announce that the page takes files', () => {
            expect(drag('dragover', { types: ['Files'] }).defaultPrevented).toBe(true);
        });

        it('should refuse several files', () => {
            dropFiles(createPhoto(), createPhoto('other.jpg'));

            expect(spectator.query(testId('file-error'))).toHaveText('Загружайте по одной иллюстрации');
            expect(preview()).not.toExist();
        });

        it.each(['dragover', 'drop'] as const)('should leave the %s of a text to the browser', type => {
            expect(drag(type, { types: ['text/plain'], files: [] }).defaultPrevented).toBe(false);
            expect(spectator.query(testId('file-error'))).not.toExist();
        });
    });

    describe('sending', () => {
        it('should name everything that is missing and send nothing', () => {
            submit();

            expect(spectator.query(testId('file-error'))).toHaveText('Выберите файл');
            expect(spectator.query(testId('title-error'))).toHaveText('Минимум 5 символов');
            expect(spectator.query(testId('source-error'))).toHaveText('Укажите источник иллюстрации');
            expect(document.activeElement).toBe(fileInput());
            expect(pictureService.uploadPicture).not.toHaveBeenCalled();
        });

        it('should keep saying what was wrong with the file', () => {
            selectFile(createPhoto('photo.png', 'image/png'));

            submit();

            expect(spectator.query(testId('file-error'))).toHaveText('Допустимый формат — только JPEG');
        });

        it('should take the reader to the text that is missing', () => {
            fillIn();
            spectator.typeInElement(' ', testId('source'));

            submit();

            expect(document.activeElement).toBe(textArea('source'));
            expect(pictureService.uploadPicture).not.toHaveBeenCalled();
        });

        it('should ask for five characters of a description and for one of a source', () => {
            pictureService.uploadPicture.mockReturnValue(new Subject());
            fillIn();
            spectator.typeInElement('Кижи', testId('title'));
            spectator.typeInElement('Я', testId('source'));

            submit();
            expect(spectator.query(testId('title-error'))).toHaveText('Минимум 5 символов');
            expect(spectator.query(testId('source-error'))).not.toExist();
            expect(pictureService.uploadPicture).not.toHaveBeenCalled();

            spectator.typeInElement('Кижи!', testId('title'));
            submit();
            expect(pictureService.uploadPicture).toHaveBeenCalledTimes(1);
        });

        it('should lead back to the gallery when the reader cancels', () => {
            expect(spectator.query(testId('cancel'))?.getAttribute('href')).toBe('/pictures');
        });

        it('should send the file with the trimmed texts', () => {
            pictureService.uploadPicture.mockReturnValue(new Subject());
            const file = fillIn();

            submit();

            expect(pictureService.uploadPicture).toHaveBeenCalledWith(file, {
                title: 'Храм в Кижах',
                source: 'Архив музея',
            });
        });

        it('should hold the form while the picture is on its way', () => {
            pictureService.uploadPicture.mockReturnValue(new Subject());
            fillIn();

            submit();
            submit();
            const drop = dropFiles(createPhoto('other.jpg'));

            expect(pictureService.uploadPicture).toHaveBeenCalledTimes(1);
            // The browser would open the file in place of the page and cut the upload off.
            expect(drop.defaultPrevented).toBe(true);
            expect(textArea('title')).toBeDisabled();
            expect(textArea('source')).toBeDisabled();
            expect(fileInput()).toBeDisabled();
            // The upload goes through whatever becomes of the page, so there is nothing to cancel.
            expect(spectator.query(testId('cancel'))?.getAttribute('aria-disabled')).toBe('true');
            expect(preview()?.getAttribute('src')).toBe('blob:preview-1');
        });
    });

    describe('the answer', () => {
        it('should open the new picture in place of the form', () => {
            pictureService.uploadPicture.mockReturnValue(of({ status: 'uploaded', picture: PICTURE }));
            fillIn();

            submit();

            expect(navigate).toHaveBeenCalledWith(['/pictures', 777], { replaceUrl: true });
            expect(notification.success).toHaveBeenCalledWith('Иллюстрация загружена');
        });

        it.each<[string, Error, boolean]>([
            // The app has reported this one itself, and Sentry would get it twice.
            ['its code is gone', new Error('Failed to fetch dynamically imported module'), true],
            ['its code came broken', new SyntaxError('Unexpected end of input'), false],
        ])(
            'should load the page of the new picture anew when %s, and report it once',
            async (_why, error, isReported) => {
                pictureService.uploadPicture.mockReturnValue(of({ status: 'uploaded', picture: PICTURE }));
                navigate.mockRejectedValue(error);
                fillIn();

                submit();
                await Promise.resolve();

                expect(replaceLocation).toHaveBeenCalledWith('/pictures/777');
                const { mockLogger } = spectator.inject(LoggerService) as unknown as MockLoggerService;
                expect(mockLogger.error).toHaveBeenCalledWith(expect.any(String), error, {
                    alreadyReported: isReported,
                });
            },
        );

        it('should not load anything anew once the page of the new picture has opened', async () => {
            pictureService.uploadPicture.mockReturnValue(of({ status: 'uploaded', picture: PICTURE }));
            fillIn();

            submit();
            await Promise.resolve();

            expect(replaceLocation).not.toHaveBeenCalled();
        });

        it('should not send the same picture again while its page is opening', () => {
            pictureService.uploadPicture.mockReturnValue(of({ status: 'uploaded', picture: PICTURE }));
            navigate.mockReturnValue(new Promise(() => undefined));
            fillIn();

            submit();
            submit();

            expect(pictureService.uploadPicture).toHaveBeenCalledTimes(1);
            expect(fileInput()).toBeDisabled();
        });

        it('should take the reader to a text that was refused', () => {
            pictureService.uploadPicture.mockReturnValue(of(refused({ title: 'Подпись слишком короткая' })));
            fillIn();

            submit();

            expect(document.activeElement).toBe(textArea('title'));
        });

        it('should show each refusal beside its field and keep what was filled in', () => {
            pictureService.uploadPicture.mockReturnValue(
                of(
                    refused({
                        title: 'Подпись слишком короткая',
                        source: 'Источник слишком длинный',
                        file: 'Не удалось прочитать изображение',
                    }),
                ),
            );
            fillIn();

            submit();

            expect(spectator.query(testId('title-error'))).toHaveText('Подпись слишком короткая');
            expect(spectator.query(testId('source-error'))).toHaveText('Источник слишком длинный');
            expect(spectator.query(testId('file-error'))).toHaveText('Не удалось прочитать изображение');
            expect(textArea('title')).toHaveValue('Храм в Кижах');
            expect(textArea('source')).toHaveValue('Архив музея');
            expect(textArea('title')).not.toBeDisabled();
            expect(preview()).toExist();
            expect(navigate).not.toHaveBeenCalled();
        });

        it.each<[string, Partial<PictureUploadErrors>, string]>([
            ['the file', { file: 'Не удалось прочитать изображение' }, 'file-error'],
            ['no field', { other: 'Ваш аккаунт ограничен' }, 'error'],
        ])('should show a refusal of %s until the next try', (_field, errors, id) => {
            pictureService.uploadPicture.mockReturnValueOnce(of(refused(errors)));
            fillIn();
            submit();
            expect(spectator.query(testId(id))).toHaveText(Object.values(errors));

            pictureService.uploadPicture.mockReturnValueOnce(new Subject());
            submit();

            expect(pictureService.uploadPicture).toHaveBeenCalledTimes(2);
            expect(spectator.query(testId(id))).not.toExist();
        });

        it('should give the form back after a failure', () => {
            pictureService.uploadPicture.mockReturnValue(throwError(() => new Error('offline')));
            fillIn();

            submit();

            expect(notification.error).toHaveBeenCalledWith('Не удалось загрузить иллюстрацию');
            expect(textArea('title')).not.toBeDisabled();
            expect(fileInput()).not.toBeDisabled();
            expect(preview()).toExist();

            submit();
            expect(pictureService.uploadPicture).toHaveBeenCalledTimes(2);
        });
    });

    describe('a page the reader is leaving while the picture is on its way', () => {
        let answer: Subject<PictureUploadOutcome>;

        beforeEach(() => {
            answer = new Subject();
            pictureService.uploadPicture.mockReturnValue(answer);
            fillIn();
            submit();
            void spectator.inject(Router).navigateByUrl('/slow');
        });

        it('should not call them back to the new picture', () => {
            answer.next({ status: 'uploaded', picture: PICTURE });

            expect(notification.success).toHaveBeenCalledWith('Иллюстрация загружена');
            expect(navigate).not.toHaveBeenCalled();
        });

        it('should tell about a refusal both where they go and in the form', () => {
            answer.next(refused({ title: 'Подпись слишком короткая' }));
            spectator.detectChanges();

            expect(notification.error).toHaveBeenCalledWith('Иллюстрация не загружена: Подпись слишком короткая');
            expect(spectator.query(testId('title-error'))).toHaveText('Подпись слишком короткая');
        });
    });

    describe('a page left while the picture is on its way', () => {
        let answer: Subject<PictureUploadOutcome>;

        beforeEach(() => {
            answer = new Subject();
            pictureService.uploadPicture.mockReturnValue(answer);
            fillIn();
            submit();
            spectator.fixture.destroy();
        });

        it('should see the upload through and leave the reader where they are', () => {
            expect(answer.observed).toBe(true);

            answer.next({ status: 'uploaded', picture: PICTURE });

            expect(notification.success).toHaveBeenCalledWith('Иллюстрация загружена');
            expect(navigate).not.toHaveBeenCalled();
        });

        it.each<[string, Partial<PictureUploadErrors>]>([
            ['the file', { file: 'Файл слишком большой' }],
            ['the title', { title: 'Файл слишком большой' }],
            ['the source', { source: 'Файл слишком большой' }],
            ['no field', { other: 'Файл слишком большой' }],
        ])('should tell about a refusal of %s, whose form is gone', (_field, errors) => {
            answer.next(refused(errors));

            expect(notification.error).toHaveBeenCalledWith('Иллюстрация не загружена: Файл слишком большой');
        });

        it('should tell about a failure', () => {
            answer.error(new Error('offline'));

            expect(notification.error).toHaveBeenCalledWith('Не удалось загрузить иллюстрацию');
        });
    });
});
