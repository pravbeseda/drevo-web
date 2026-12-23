import { PicturePendingCardComponent } from './picture-pending-card.component';
import { PendingGroup } from '../../services/pictures-history.service';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { PicturePending } from '@drevo-web/shared';
import { ModalService } from '@drevo-web/ui/modal';
import { EMPTY } from 'rxjs';

const createPending = (overrides: Partial<PicturePending> = {}): PicturePending => ({
    id: 1,
    pictureId: 10,
    pendingType: 'edit_title',
    title: 'New Title',
    source: undefined,
    reason: undefined,
    width: undefined,
    height: undefined,
    user: 'otheruser',
    date: new Date('2026-04-25'),
    currentTitle: 'Old Title',
    currentSource: undefined,
    currentThumbnailUrl: '/images/thumbs/folder/000010.jpg',
    currentWidth: 800,
    currentHeight: 600,
    pendingImageUrl: undefined,
    isPictureDeleted: false,
    ...overrides,
});

const createGroup = (overrides: Partial<PendingGroup> = {}): PendingGroup => ({
    pictureId: 10,
    currentTitle: 'Old Title',
    currentThumbnailUrl: '/images/thumbs/folder/000010.jpg',
    isPictureDeleted: false,
    items: [createPending()],
    ...overrides,
});

const createDeletedGroup = (overrides: Partial<PendingGroup> = {}): PendingGroup =>
    createGroup({
        isPictureDeleted: true,
        currentTitle: undefined,
        currentThumbnailUrl: undefined,
        items: [createPending({ id: 7, isPictureDeleted: true, currentTitle: undefined })],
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

    it('should emit pictureClick on card click', () => {
        const spy = jest.spyOn(spectator.component.pictureClick, 'emit');
        spectator.click('[data-testid="pending-card"]');
        expect(spy).toHaveBeenCalledWith(10);
    });

    it('should show delete label for delete type', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ pendingType: 'delete' })] }),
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
                        createPending({ id: 2, pendingType: 'edit_file', user: 'user2' }),
                    ],
                }),
            },
        });

        expect(spectator.queryAll('[data-testid="pending-item"]')).toHaveLength(2);
    });

    it('should show edit_file label', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ pendingType: 'edit_file' })] }),
            },
        });

        expect(spectator.query('[data-testid="pending-item-type"]')?.textContent?.trim()).toBe('Замена файла');
    });

    it('should show edit_both label', () => {
        spectator = createComponent({
            props: {
                group: createGroup({ items: [createPending({ pendingType: 'edit_both' })] }),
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
                    createPending({ id: 2, pendingType: 'delete', title: undefined, reason: 'Повтор' }),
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

    describe('when the picture has been deleted', () => {
        beforeEach(() => {
            spectator = createComponent({ props: { group: createDeletedGroup() } });
        });

        it('should say the picture is gone instead of showing a title', () => {
            expect(spectator.query('[data-testid="pending-card-title"]')?.textContent?.trim()).toBe(
                'Иллюстрация удалена',
            );
        });

        it('should not render a thumbnail', () => {
            expect(spectator.query('[data-testid="pending-card-thumbnail"]')).toBeNull();
        });

        it('should not navigate to the missing picture', () => {
            const spy = jest.spyOn(spectator.component.pictureClick, 'emit');
            spectator.click('[data-testid="pending-card"]');
            expect(spy).not.toHaveBeenCalled();
        });

        it('should emit deletePending with the pending id', () => {
            const spy = jest.spyOn(spectator.component.deletePending, 'emit');
            spectator.click('[data-testid="pending-item-delete"]');
            expect(spy).toHaveBeenCalledWith(7);
        });

        it('should leave Space on the delete button to the browser', () => {
            const event = spectator.dispatchKeyboardEvent('[data-testid="pending-item-delete"]', 'keydown', ' ');

            expect(event.defaultPrevented).toBe(false);
        });
    });

    it('should swallow Space on a card that navigates, so the page does not scroll', () => {
        const event = spectator.dispatchKeyboardEvent('[data-testid="pending-card"]', 'keydown', ' ');

        expect(event.defaultPrevented).toBe(true);
    });

    it('should not offer deletion while the picture exists', () => {
        expect(spectator.query('[data-testid="pending-item-delete"]')).toBeNull();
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
