import { PictureDeleteDialogComponent } from './picture-delete-dialog.component';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

describe('PictureDeleteDialogComponent', () => {
    let spectator: Spectator<PictureDeleteDialogComponent>;
    let closeFn: jest.Mock;

    const reasonInput = '[data-testid="picture-delete-dialog-reason"]';
    const confirmButton = '[data-testid="picture-delete-dialog-confirm"]';

    const createComponent = createComponentFactory({ component: PictureDeleteDialogComponent });

    beforeEach(() => {
        closeFn = jest.fn();
        const modalData: ModalData<undefined, string> = { data: undefined, close: closeFn };
        spectator = createComponent({ providers: [{ provide: MODAL_DATA, useValue: modalData }] });
    });

    it('should say what is asked for', () => {
        expect(spectator.query('[data-testid="picture-delete-dialog-heading"]')).toHaveText('Удаление иллюстрации');
    });

    it('should not send a request without a reason', () => {
        expect(spectator.query(confirmButton)).toBeDisabled();

        spectator.typeInElement('   ', reasonInput);

        expect(spectator.query('[data-testid="picture-delete-dialog-reason-error"]')).toHaveExactTrimmedText(
            'Укажите причину удаления',
        );
        expect(spectator.query(confirmButton)).toBeDisabled();
    });

    it('should close with the trimmed reason', () => {
        spectator.typeInElement(' Повтор другой иллюстрации ', reasonInput);

        spectator.click(confirmButton);

        expect(closeFn).toHaveBeenCalledWith('Повтор другой иллюстрации');
    });

    it('should close without result on cancel', () => {
        spectator.click('[data-testid="picture-delete-dialog-cancel"]');

        expect(closeFn).toHaveBeenCalledWith();
    });
});
