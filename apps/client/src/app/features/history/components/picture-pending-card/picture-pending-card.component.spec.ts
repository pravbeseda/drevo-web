import { PicturePendingCardComponent } from './picture-pending-card.component';
import { PendingGroup } from '../../services/pictures-history.service';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { Picture, PicturePending } from '@drevo-web/shared';
import { ModalService } from '@drevo-web/ui/modal';
import { EMPTY } from 'rxjs';

const picture: Picture = {
    id: 10,
    title: 'Old Title',
    source: undefined,
    user: 'uploader',
    date: new Date('2026-04-01'),
    width: 800,
    height: 600,
    imageUrl: '/images/folder/000010.jpg',
    thumbnailUrl: '/images/thumbs/folder/000010.jpg',
    canEdit: false,
};

const createPending = (overrides: Partial<PicturePending> = {}): PicturePending => ({
    id: 1,
    type: 'edit',
    picture,
    title: 'New Title',
    source: undefined,
    reason: undefined,
    imageUrl: undefined,
    requester: { id: 5, name: 'otheruser' },
    date: new Date('2026-04-25'),
    ...overrides,
});

const createGroup = (overrides: Partial<PendingGroup> = {}): PendingGroup => ({
    picture,
    items: [createPending()],
    ...overrides,
});

describe('PicturePendingCardComponent', () => {
    let spectator: Spectator<PicturePendingCardComponent>;

    const createComponent = createComponentFactory({
        component: PicturePendingCardComponent,
        providers: [mockLoggerProvider(), mockProvider(ModalService, { open: jest.fn(() => EMPTY) })],
    });

    beforeEach(() => {
        spectator = createComponent({
            props: {
                group: createGroup(),
            },
        });
    });

    it('should create', () => {
        expect(spectator.component).toBeTruthy();
    });

    it('should display picture title', () => {
        expect(spectator.query('[data-testid="pending-card-title"]')?.textContent?.trim()).toBe('Old Title');
    });

    it('should display thumbnail', () => {
        const img = spectator.query<HTMLImageElement>('[data-testid="pending-card-thumbnail"]');
        expect(img?.src).toContain('/images/thumbs/folder/000010.jpg');
    });

    it('should display pending type label', () => {
        expect(spectator.query('[data-testid="pending-item-type"]')?.textContent?.trim()).toBe('Изменение описания');
    });

    it('should display author name', () => {
        expect(spectator.query('[data-testid="pending-item-author"]')?.textContent?.trim()).toBe('otheruser');
    });

    it('should offer the author profile from the name', () => {
        expect(
            spectator.query(UserLinkComponent, { parentSelector: '[data-testid="pending-item-author"]' })?.name(),
        ).toBe('otheruser');
    });

    it('should open the profile without opening the picture', () => {
        const spy = jest.spyOn(spectator.component.pictureClick, 'emit');

        spectator.click('[data-testid="user-link"]');

        expect(spectator.inject(ModalService).open).toHaveBeenCalled();
        expect(spy).not.toHaveBeenCalled();
    });

    it('should be a button named after the picture', () => {
        const card = spectator.query('[data-testid="pending-card"]');

        expect(card).toHaveAttribute('role', 'button');
        expect(card).toHaveAttribute('tabindex', '0');
        expect(card).toHaveAttribute('aria-label', 'Перейти к иллюстрации: Old Title');
    });

    it('should emit pictureClick on card click', () => {
        const spy = jest.spyOn(spectator.component.pictureClick, 'emit');
        spectator.click('[data-testid="pending-card"]');
        expect(spy).toHaveBeenCalledWith(10);
    });

    it('should show delete label for delete type', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ type: 'delete' })] }),
            },
        });

        expect(spectator.query('[data-testid="pending-item-type"]')?.textContent?.trim()).toBe('Удаление иллюстрации');
    });

    it('should show multiple pending items in a group', () => {
        spectator = createComponent({
            props: {
                group: createGroup({
                    items: [
                        createPending({ id: 1 }),
                        createPending({ id: 2, type: 'replace', requester: { id: 6, name: 'user2' } }),
                    ],
                }),
            },
        });

        expect(spectator.queryAll('[data-testid="pending-item"]')).toHaveLength(2);
    });

    it('should name a new file alone', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ type: 'replace', title: 'Old Title' })] }),
            },
        });

        expect(spectator.query('[data-testid="pending-item-type"]')?.textContent?.trim()).toBe('Замена файла');
    });

    it('should name a new title together with a new file', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ type: 'replace' })] }),
            },
        });

        expect(spectator.query('[data-testid="pending-item-type"]')?.textContent?.trim()).toBe(
            'Изменение описания и файла',
        );
    });

    it('should show the proposed source and the reason of each request', () => {
        spectator.setInput(
            'group',
            createGroup({
                items: [
                    createPending({ id: 1, title: 'Old Title', source: 'Архив музея', reason: 'Нашёлся оригинал' }),
                    createPending({ id: 2, type: 'delete', title: undefined, reason: 'Повтор' }),
                ],
            }),
        );

        expect(spectator.query('[data-testid="pending-item-type"]')).toHaveExactTrimmedText('Изменение источника');
        expect(spectator.query('[data-testid="pending-item-new-source"]')).toHaveText('Архив музея');
        expect(spectator.queryAll('[data-testid="pending-item-reason"]').map(el => el.textContent.trim())).toEqual([
            'Причина: Нашёлся оригинал',
            'Причина: Повтор',
        ]);
    });

    it('should add no lines to a request without a source and a reason', () => {
        expect(spectator.query('[data-testid="pending-item-new-source"]')).toBeNull();
        expect(spectator.query('[data-testid="pending-item-reason"]')).toBeNull();
    });

    it('should swallow Space, so the page does not scroll', () => {
        const event = spectator.dispatchKeyboardEvent('[data-testid="pending-card"]', 'keydown', ' ');

        expect(event.defaultPrevented).toBe(true);
    });

    it('should emit pictureClick on Enter keydown', () => {
        const spy = jest.spyOn(spectator.component.pictureClick, 'emit');
        spectator.dispatchKeyboardEvent('[data-testid="pending-card"]', 'keydown', 'Enter');
        expect(spy).toHaveBeenCalledWith(10);
    });

    it('should emit pictureClick on Space keydown', () => {
        const spy = jest.spyOn(spectator.component.pictureClick, 'emit');
        spectator.dispatchKeyboardEvent('[data-testid="pending-card"]', 'keydown', ' ');
        expect(spy).toHaveBeenCalledWith(10);
    });
});
