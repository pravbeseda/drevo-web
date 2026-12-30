import { Picture, PicturePending } from '@drevo-web/shared';
import { expectObjectLike } from '@drevo-web/shared/testing';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { UserLinkComponent } from '../../../../shared/components/user-link/user-link.component';
import { PendingBannerComponent } from './pending-banner.component';

describe('PendingBannerComponent', () => {
    let spectator: Spectator<PendingBannerComponent>;

    const mockPicture: Picture = {
        id: 42,
        title: 'Старое описание',
        source: undefined,
        user: 'Uploader',
        date: new Date('2025-01-05T10:00:00Z'),
        width: 800,
        height: 600,
        imageUrl: '/images/0000/000042.jpg?v=1',
        thumbnailUrl: '/images/thumbs/0000/000042.jpg?v=1',
        canEdit: false,
    };

    const mockPending: PicturePending = {
        id: 10,
        type: 'replace',
        picture: mockPicture,
        title: 'Новое описание',
        source: undefined,
        reason: undefined,
        imageUrl: '/images/pending/42_pp10.jpg',
        requester: { id: 1, name: 'Editor' },
        date: new Date('2025-03-11T10:00:00Z'),
    };

    const foreignPending: PicturePending = { ...mockPending, requester: { id: 2, name: 'Another User' } };

    const createComponent = createComponentFactory({
        component: PendingBannerComponent,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        spectator = createComponent({
            props: {
                pending: mockPending,
                currentUserId: 1,
                canModerate: false,
            },
        });
    });

    it('should show cancel button for own pending', () => {
        expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeTruthy();
        expect(spectator.query('[data-testid="pending-banner-author"]')).toBeNull();
        expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeNull();
    });

    it('should show author name for foreign pending to regular user', () => {
        spectator = createComponent({
            props: {
                pending: foreignPending,
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Another User');
        expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
        expect(spectator.query('[data-testid="pending-banner-approve"]')).toBeNull();
        expect(spectator.query('[data-testid="pending-banner-reject"]')).toBeNull();
    });

    it('should not take a request of a namesake for its own', () => {
        spectator.setInput('pending', { ...mockPending, requester: { id: 2, name: 'Editor' } });

        expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Editor');
        expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
    });

    it('should take no request for its own while the user is unknown', () => {
        spectator.setInput('currentUserId', undefined);

        expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Editor');
        expect(spectator.query('[data-testid="pending-banner-cancel"]')).toBeNull();
    });

    it('should offer the profile of the author of a foreign pending from the name', () => {
        spectator = createComponent({
            props: {
                pending: foreignPending,
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(
            spectator.query(UserLinkComponent, { parentSelector: '[data-testid="pending-banner-author"]' })?.name(),
        ).toBe('Another User');
    });

    it('should show moderation buttons for foreign pending to moderator', () => {
        spectator = createComponent({
            props: {
                pending: foreignPending,
                currentUserId: 1,
                canModerate: true,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-approve"]')).toHaveExactTrimmedText('OK');
        expect(spectator.query('[data-testid="pending-banner-reject"]')).toBeTruthy();
        expect(spectator.query('[data-testid="pending-banner-author"]')).toHaveText('Another User');
    });

    // A red "reject" on a delete request reads as "delete", so reject stays neutral.
    it('should render approve as primary and reject as neutral', () => {
        spectator = createComponent({
            props: {
                pending: { ...foreignPending, type: 'delete' },
                currentUserId: 1,
                canModerate: true,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-approve"]')).toHaveClass('accent-primary');
        expect(spectator.query('[data-testid="pending-banner-reject"]')).toHaveClass('accent-secondary');
    });

    it('should render title and image previews when pending contains them', () => {
        expect(spectator.query('[data-testid="pending-banner-new-title"]')).toHaveText('Новое описание');
        const preview = spectator.query('[data-testid="pending-banner-new-image"]') as HTMLImageElement;
        expect(preview).toBeTruthy();
        expect(preview.getAttribute('src')).toBe('/images/pending/42_pp10.jpg');
    });

    it('should show the proposed source and the reason', () => {
        spectator.setInput('pending', { ...mockPending, source: 'Архив музея', reason: 'Нашёлся оригинал' });

        expect(spectator.query('[data-testid="pending-banner-new-source"]')).toHaveText('Архив музея');
        expect(spectator.query('[data-testid="pending-banner-reason"]')).toHaveText('Нашёлся оригинал');
    });

    it('should not claim a new title when the source alone changes', () => {
        spectator.setInput('pending', {
            ...mockPending,
            type: 'edit',
            title: mockPicture.title,
            source: 'Архив музея',
        });

        expect(spectator.query('[data-testid="pending-banner-text"]')).toHaveExactTrimmedText('Изменение источника');
        expect(spectator.query('[data-testid="pending-banner-new-title"]')).toBeNull();
    });

    it('should show the reason of a deletion', () => {
        spectator.setInput('pending', {
            ...mockPending,
            type: 'delete',
            title: undefined,
            reason: 'Повтор другой иллюстрации',
        });

        expect(spectator.query('[data-testid="pending-banner-reason"]')).toHaveText('Повтор другой иллюстрации');
    });

    it('should emit action output on button click', () => {
        const actionSpy = jest.fn();
        spectator.output('action').subscribe(actionSpy);

        spectator.click('[data-testid="pending-banner-cancel"]');

        expect(actionSpy).toHaveBeenCalledWith({
            pending: expectObjectLike<PicturePending>({ id: 10 }),
            action: 'cancel',
        });
    });

    it('should emit imageClick output on image click', () => {
        const imageClickSpy = jest.fn();
        spectator.output('imageClick').subscribe(imageClickSpy);

        spectator.click('[data-testid="pending-banner-new-image"]');

        expect(imageClickSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }));
    });

    it('should show correct label for a change of the texts', () => {
        spectator = createComponent({
            props: {
                pending: { ...mockPending, type: 'edit', imageUrl: undefined },
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-text"]')).toHaveText('Изменение описания');
    });

    it('should show correct label for a new file alone', () => {
        spectator = createComponent({
            props: {
                pending: { ...mockPending, title: mockPicture.title },
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-text"]')).toHaveText('Замена файла');
    });

    it('should show correct label for a deletion', () => {
        spectator = createComponent({
            props: {
                pending: { ...mockPending, type: 'delete' },
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-text"]')).toHaveText('Удаление иллюстрации');
    });

    it('should not show title preview for a new file alone', () => {
        spectator = createComponent({
            props: {
                pending: { ...mockPending, title: mockPicture.title },
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-new-title"]')).toBeNull();
    });

    it('should not show image preview when the request brings no new file', () => {
        spectator = createComponent({
            props: {
                pending: { ...mockPending, imageUrl: undefined },
                currentUserId: 1,
                canModerate: false,
            },
        });

        expect(spectator.query('[data-testid="pending-banner-new-image"]')).toBeNull();
    });

    it('should disable buttons when isBusy', () => {
        spectator = createComponent({
            props: {
                pending: mockPending,
                currentUserId: 1,
                canModerate: false,
                isBusy: true,
            },
        });

        const cancelButton = spectator.query('[data-testid="pending-banner-cancel"]');
        expect(
            cancelButton?.getAttribute('ng-reflect-disabled') ?? cancelButton?.hasAttribute('disabled'),
        ).toBeTruthy();
    });

    it('should emit approve action on approve button click', () => {
        spectator = createComponent({
            props: {
                pending: foreignPending,
                currentUserId: 1,
                canModerate: true,
            },
        });

        const actionSpy = jest.fn();
        spectator.output('action').subscribe(actionSpy);

        spectator.click('[data-testid="pending-banner-approve"]');

        expect(actionSpy).toHaveBeenCalledWith(expect.objectContaining({ action: 'approve' }));
    });

    it('should emit reject action on reject button click', () => {
        spectator = createComponent({
            props: {
                pending: foreignPending,
                currentUserId: 1,
                canModerate: true,
            },
        });

        const actionSpy = jest.fn();
        spectator.output('action').subscribe(actionSpy);

        spectator.click('[data-testid="pending-banner-reject"]');

        expect(actionSpy).toHaveBeenCalledWith(expect.objectContaining({ action: 'reject' }));
    });

    it('should emit imageClick on Enter keydown', () => {
        const imageClickSpy = jest.fn();
        spectator.output('imageClick').subscribe(imageClickSpy);

        spectator.dispatchKeyboardEvent('[data-testid="pending-banner-new-image"]', 'keydown', 'Enter');

        expect(imageClickSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }));
    });

    it('should emit imageClick on Space keydown', () => {
        const imageClickSpy = jest.fn();
        spectator.output('imageClick').subscribe(imageClickSpy);

        spectator.dispatchKeyboardEvent('[data-testid="pending-banner-new-image"]', 'keydown', ' ');

        expect(imageClickSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }));
    });
});
