import { PictureDeleteDialogComponent, PictureDeleteDialogData } from './picture-delete-dialog.component';
import { PictureChangeErrors } from '@drevo-web/shared';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

describe('PictureDeleteDialogComponent', () => {
    let spectator: Spectator<PictureDeleteDialogComponent>;
    let closeFn: jest.Mock;

    const reasonInput = '[data-testid="picture-delete-dialog-reason"]';
    const confirmButton = '[data-testid="picture-delete-dialog-confirm"]';

    const noErrors: PictureChangeErrors = { title: undefined, source: undefined, reason: undefined, other: undefined };

    const createComponent = createComponentFactory({ component: PictureDeleteDialogComponent });

    function setup(reason?: string, errors: Partial<PictureChangeErrors> = {}): void {
        closeFn = jest.fn();
        const modalData: ModalData<PictureDeleteDialogData, string> = {
            data: { reason, errors: { ...noErrors, ...errors } },
            close: closeFn,
        };
        spectator = createComponent({ providers: [{ provide: MODAL_DATA, useValue: modalData }] });
    }

    it('should give back a reason typed before', () => {
        setup('Повтор другой иллюстрации');

        expect(spectator.query(reasonInput)).toHaveValue('Повтор другой иллюстрации');
    });

    it('should say what is asked for', () => {
        setup();
        expect(spectator.query('[data-testid="picture-delete-dialog-heading"]')).toHaveText('Удаление иллюстрации');
    });

    it('should not send a request without a reason', () => {
        setup();
        spectator.click(confirmButton);

        expect(closeFn).not.toHaveBeenCalled();
        expect(spectator.query(reasonInput)).toBeFocused();
        expect(spectator.query('[data-testid="picture-delete-dialog-reason-error"]')).toHaveExactTrimmedText(
            'Укажите причину удаления',
        );
    });

    it('should close with the trimmed reason', () => {
        setup();
        spectator.typeInElement(' Повтор другой иллюстрации ', reasonInput);

        spectator.click(confirmButton);

        expect(closeFn).toHaveBeenCalledWith('Повтор другой иллюстрации');
    });

    it('should close without result on cancel', () => {
        setup();
        spectator.click('[data-testid="picture-delete-dialog-cancel"]');

        expect(closeFn).toHaveBeenCalledWith();
    });

    it('should say why the last try was refused', () => {
        setup('Повтор', { reason: 'Причина слишком длинная', other: 'Ваш аккаунт ограничен' });

        expect(spectator.query('[data-testid="picture-delete-dialog-reason-error"]')).toHaveExactTrimmedText(
            'Причина слишком длинная',
        );
        expect(spectator.query('[data-testid="picture-delete-dialog-error"]')).toHaveExactTrimmedText(
            'Ваш аккаунт ограничен',
        );
    });
});
