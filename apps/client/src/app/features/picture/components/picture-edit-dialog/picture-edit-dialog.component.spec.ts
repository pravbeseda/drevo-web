import { PictureEditDialogComponent, PictureEditDialogData } from './picture-edit-dialog.component';
import { PictureEdit } from '@drevo-web/shared';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

describe('PictureEditDialogComponent', () => {
    let spectator: Spectator<PictureEditDialogComponent>;
    let closeFn: jest.Mock;

    const titleInput = '[data-testid="picture-edit-dialog-title"]';
    const sourceInput = '[data-testid="picture-edit-dialog-source"]';
    const reasonInput = '[data-testid="picture-edit-dialog-reason"]';
    const confirmButton = '[data-testid="picture-edit-dialog-confirm"]';

    const defaultData: PictureEditDialogData = {
        heading: 'Замена файла',
        confirmLabel: 'Заменить',
        previewUrl: 'blob:http://localhost/preview-123',
        title: 'Вид на Кремль',
        source: 'Открытка 1912 года',
        reason: undefined,
        asksReason: true,
    };

    const createComponent = createComponentFactory({ component: PictureEditDialogComponent });

    function setup(data: Partial<PictureEditDialogData> = {}): void {
        closeFn = jest.fn();
        const modalData: ModalData<PictureEditDialogData, PictureEdit> = {
            data: { ...defaultData, ...data },
            close: closeFn,
        };
        spectator = createComponent({ providers: [{ provide: MODAL_DATA, useValue: modalData }] });
    }

    it('should name the action it was opened for', () => {
        setup();

        expect(spectator.query('[data-testid="picture-edit-dialog-heading"]')).toHaveText('Замена файла');
        expect(spectator.query(confirmButton)).toHaveText('Заменить');
    });

    it('should show the preview', () => {
        setup();

        expect(spectator.query('[data-testid="picture-edit-dialog-preview"]')).toHaveAttribute(
            'src',
            'blob:http://localhost/preview-123',
        );
    });

    it('should prefill the current title and source', () => {
        setup();

        expect(spectator.query(titleInput)).toHaveValue('Вид на Кремль');
        expect(spectator.query(sourceInput)).toHaveValue('Открытка 1912 года');
        expect(spectator.query(reasonInput)).toHaveValue('');
    });

    it('should give back a reason typed before', () => {
        setup({ reason: 'Нашёлся оригинал' });

        expect(spectator.query(reasonInput)).toHaveValue('Нашёлся оригинал');
    });

    it('should not ask a moderator for a reason', () => {
        setup({ asksReason: false });

        expect(spectator.query(reasonInput)).toBeNull();
    });

    it('should ask for the missing source once the reader tries to confirm', () => {
        setup({ source: undefined });
        const sourceError = '[data-testid="picture-edit-dialog-source-error"]';
        expect(spectator.query(sourceError)).toBeNull();

        spectator.click(confirmButton);

        expect(closeFn).not.toHaveBeenCalled();
        expect(spectator.query(sourceError)).toHaveExactTrimmedText('Укажите источник иллюстрации');
        expect(spectator.query(sourceInput)).toBeFocused();

        spectator.typeInElement('Архив музея', sourceInput);
        spectator.click(confirmButton);

        expect(spectator.query(sourceError)).toBeNull();
        expect(closeFn).toHaveBeenCalledTimes(1);
    });

    it('should show every error at once and start from the first', () => {
        setup({ title: 'Аб', source: undefined });

        spectator.click(confirmButton);

        expect(spectator.query('[data-testid="picture-edit-dialog-title-error"]')).toExist();
        expect(spectator.query('[data-testid="picture-edit-dialog-source-error"]')).toExist();
        expect(spectator.query(titleInput)).toBeFocused();
    });

    it.each([
        ['a short title', titleInput, '  Аб  ', 'Минимум 5 символов'],
        ['a long title', titleInput, 'я'.repeat(501), 'Максимум 500 символов'],
        ['a blank source', sourceInput, '   ', 'Укажите источник иллюстрации'],
        ['a long source', sourceInput, 'я'.repeat(501), 'Максимум 500 символов'],
        ['a long reason', reasonInput, 'я'.repeat(501), 'Максимум 500 символов'],
    ])('should refuse %s', (_name, input, text, message) => {
        setup();

        spectator.typeInElement(text, input);

        expect(spectator.query(input.replace('"]', '-error"]'))).toHaveExactTrimmedText(message);
        spectator.click(confirmButton);
        expect(closeFn).not.toHaveBeenCalled();
    });

    it('should close with trimmed texts', () => {
        setup();
        spectator.typeInElement('  Новое описание ', titleInput);
        spectator.typeInElement(' Архив музея\nhttps://example.org/1 ', sourceInput);
        spectator.typeInElement(' Нашёлся оригинал ', reasonInput);

        spectator.click(confirmButton);

        expect(closeFn).toHaveBeenCalledWith({
            title: 'Новое описание',
            source: 'Архив музея\nhttps://example.org/1',
            reason: 'Нашёлся оригинал',
        });
    });

    it('should close without a reason when none is given', () => {
        setup();
        spectator.typeInElement('  ', reasonInput);

        spectator.click(confirmButton);

        expect(closeFn).toHaveBeenCalledWith({
            title: 'Вид на Кремль',
            source: 'Открытка 1912 года',
            reason: undefined,
        });
    });

    it('should close without result on cancel', () => {
        setup();

        spectator.click('[data-testid="picture-edit-dialog-cancel"]');

        expect(closeFn).toHaveBeenCalledWith();
    });
});
