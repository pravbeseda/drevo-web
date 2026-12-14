import { InworkItem } from '@drevo-web/shared';
import { ConfirmationService } from '@drevo-web/ui/confirmation';
import { IconButtonComponent } from '@drevo-web/ui/icon-button';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { UserLinkComponent } from '../user-link/user-link.component';
import { InworkItemComponent } from './inwork-item.component';

function createInworkItem(overrides: Partial<InworkItem> = {}): InworkItem {
    return {
        id: 42,
        module: 'articles',
        title: 'Тестовая статья',
        author: 'Test User',
        lastTime: '2025-01-15T12:00:00',
        age: 125,
        ...overrides,
    };
}

describe('InworkItemComponent', () => {
    let spectator: Spectator<InworkItemComponent>;
    let confirmationService: jest.Mocked<ConfirmationService>;

    const createComponent = createComponentFactory({
        component: InworkItemComponent,
        providers: [
            mockProvider(ConfirmationService, {
                open: jest.fn().mockReturnValue(of('confirm')),
            }),
        ],
    });

    beforeEach(() => {
        spectator = createComponent({
            props: {
                item: createInworkItem(),
            },
        });
        confirmationService = spectator.inject(ConfirmationService);
    });

    it('should create', () => {
        expect(spectator.component).toBeTruthy();
    });

    it('should render item data', () => {
        expect(spectator.query('[data-testid="inwork-title"]')).toHaveText('Тестовая статья');
        expect(spectator.query('[data-testid="inwork-age"]')).toHaveText('2 мин. назад');
        expect(spectator.query('[data-testid="inwork-meta"]')).toHaveText('Test User');
        expect(spectator.query('[data-testid="inwork-meta"]')).toHaveText(', ред.');
    });

    it('should put the comma right after the name, with no space before it', () => {
        const linkHost = spectator.query('[data-testid="user-link"]')?.parentElement;

        expect(linkHost?.nextSibling?.textContent).toBe(', ред.');
    });

    it('should offer the author profile from the name', () => {
        expect(spectator.query(UserLinkComponent, { parentSelector: '[data-testid="inwork-meta"]' })?.name()).toBe(
            'Test User',
        );
    });

    it('should show at least 1 minute for age under 60 seconds', () => {
        spectator.setInput('item', createInworkItem({ age: 30 }));

        expect(spectator.query('[data-testid="inwork-age"]')).toHaveText('1 мин. назад');
    });

    it('should render new article type when item id is zero', () => {
        spectator.setInput('item', createInworkItem({ id: 0 }));

        expect(spectator.query('[data-testid="inwork-meta"]')).toHaveText(', нов.');
    });

    it('should show cancel button for own item', () => {
        spectator.setInput('isOwn', true);

        expect(spectator.query(IconButtonComponent)?.icon()).toBe('close');
    });

    it('should not show cancel button for other users item', () => {
        expect(spectator.query('[data-testid="cancel-inwork-button"]')).toBeFalsy();
    });

    it('should emit cancel after confirmation', () => {
        spectator.setInput('isOwn', true);
        const cancelSpy = jest.fn();
        spectator.output('cancelEditing').subscribe(cancelSpy);

        spectator.query(IconButtonComponent)?.clicked.emit();

        expect(confirmationService.open).toHaveBeenCalled();
        expect(cancelSpy).toHaveBeenCalledWith('Тестовая статья');
    });

    it('should not emit cancel when confirmation is rejected', () => {
        confirmationService.open.mockReturnValue(of('cancel'));
        spectator.setInput('isOwn', true);
        const cancelSpy = jest.fn();
        spectator.output('cancelEditing').subscribe(cancelSpy);

        spectator.query(IconButtonComponent)?.clicked.emit();

        expect(cancelSpy).not.toHaveBeenCalled();
    });
});
