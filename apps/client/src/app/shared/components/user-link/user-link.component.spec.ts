import { UserLinkComponent } from './user-link.component';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ModalService } from '@drevo-web/ui/modal';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { EMPTY } from 'rxjs';

describe('UserLinkComponent', () => {
    let spectator: Spectator<UserLinkComponent>;

    const createComponent = createComponentFactory({
        component: UserLinkComponent,
        providers: [mockLoggerProvider(), mockProvider(ModalService, { open: jest.fn(() => EMPTY) })],
        detectChanges: false,
    });

    beforeEach(() => {
        spectator = createComponent();
        spectator.setInput('name', 'Николай А.');
        spectator.detectChanges();
    });

    const link = (): HTMLButtonElement =>
        spectator.query<HTMLButtonElement>('[data-testid="user-link"]') as HTMLButtonElement;

    it('should show the name as a control that opens a dialog', () => {
        expect(link()).toHaveText('Николай А.');
        expect(link().tagName).toBe('BUTTON');
        expect(link()).toHaveAttribute('aria-haspopup', 'dialog');
    });

    it('should open the profile of that name in a modal', async () => {
        spectator.click(link());

        const modalService = spectator.inject(ModalService);
        expect(modalService.open).toHaveBeenCalledWith(expect.any(Function), {
            data: { name: 'Николай А.' },
            width: '900px',
        });
        const [loader] = modalService.open.mock.calls[0];
        expect((await loader()).name).toBe('UserProfileModalComponent');
    });

    it('should keep the click from reaching the row around it', () => {
        const rowClick = jest.fn();
        spectator.element.addEventListener('click', rowClick);

        spectator.click(link());

        expect(rowClick).not.toHaveBeenCalled();
    });

    it('should keep Enter and Space from reaching the row around it', () => {
        const rowKey = jest.fn();
        spectator.element.addEventListener('keydown', rowKey);

        spectator.dispatchKeyboardEvent(link(), 'keydown', 'Enter');
        spectator.dispatchKeyboardEvent(link(), 'keydown', ' ');

        expect(rowKey).not.toHaveBeenCalled();
    });
});
