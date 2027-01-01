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

    describe('correcting the texts', () => {
        const newTitle = '[data-testid="pending-banner-new-title"]';
        const newSource = '[data-testid="pending-banner-new-source"]';
        const approve = '[data-testid="pending-banner-approve"]';

        const textsPending: PicturePending = {
            ...foreignPending,
            type: 'edit',
            imageUrl: undefined,
            title: 'Новое описание',
            source: 'Архив музея',
            reason: 'Нашёлся оригинал',
        };

        let actionSpy: jest.Mock;

        function setup(pending = textsPending, canModerate = true): void {
            spectator = createComponent({ props: { pending, currentUserId: 1, canModerate } });
            actionSpy = jest.fn();
            spectator.output('action').subscribe(actionSpy);
        }

        it('should let a moderator type in both texts of a foreign pending', () => {
            setup();

            expect(spectator.query('[data-testid="pending-banner-text"]')).toHaveExactTrimmedText(
                'Изменение описания и источника',
            );
            expect(spectator.query(newTitle)).toHaveValue('Новое описание');
            expect(spectator.query(newSource)).toHaveValue('Архив музея');
            expect(spectator.query('[data-testid="pending-banner-reason"]')).toHaveExactTrimmedText('Нашёлся оригинал');
        });

        it.each<readonly [string, PicturePending, boolean]>([
            ['a member', textsPending, false],
            ['the moderator who asked for it', { ...textsPending, requester: mockPending.requester }, true],
        ])('should only show the texts to %s', (_reader, pending, canModerate) => {
            setup(pending, canModerate);

            expect(spectator.query(newTitle)).toHaveExactTrimmedText('Новое описание');
            expect(spectator.query(newSource)).toHaveExactTrimmedText('Архив музея');
        });

        it('should approve the texts as the moderator has corrected them', () => {
            setup();

            spectator.typeInElement(' Описание без ошибки ', newTitle);
            spectator.typeInElement('Архив музея, ф. 7', newSource);
            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith({
                pending: textsPending,
                action: 'approve',
                correction: { title: 'Описание без ошибки', source: 'Архив музея, ф. 7' },
            });
        });

        it('should send the text it does not show along with the corrected one', () => {
            setup({ ...textsPending, title: mockPicture.title });
            expect(spectator.query(newTitle)).toBeNull();

            spectator.typeInElement('Архив музея, ф. 7', newSource);
            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith(
                expect.objectContaining({ correction: { title: mockPicture.title, source: 'Архив музея, ф. 7' } }),
            );
        });

        it('should call no correction what only adds blanks around, or is typed back', () => {
            setup();

            spectator.typeInElement('Новое описание ', newTitle);
            spectator.typeInElement('Другой архив', newSource);
            spectator.typeInElement('Архив музея', newSource);
            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith({ pending: textsPending, action: 'approve', correction: undefined });
        });

        it('should not approve a corrected text the API would refuse', () => {
            setup();

            spectator.typeInElement('Вид', newTitle);
            spectator.click(approve);

            expect(actionSpy).not.toHaveBeenCalled();
            expect(spectator.query('[data-testid="pending-banner-new-title-error"]')).toHaveExactTrimmedText(
                'Минимум 5 символов',
            );
            expect(spectator.query(newTitle)).toBeFocused();
        });

        it('should ask for a source that has been wiped', () => {
            setup();

            spectator.typeInElement('', newSource);
            spectator.click(approve);

            expect(actionSpy).not.toHaveBeenCalled();
            expect(spectator.query('[data-testid="pending-banner-new-source-error"]')).toHaveExactTrimmedText(
                'Укажите источник иллюстрации',
            );
        });

        it('should approve a request nobody has corrected whatever its texts are', () => {
            setup({ ...textsPending, title: 'Вид' });

            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith(expect.objectContaining({ action: 'approve' }));
        });

        it('should reject without a look at what is typed', () => {
            setup();

            spectator.typeInElement('Вид', newTitle);
            spectator.click('[data-testid="pending-banner-reject"]');

            expect(actionSpy).toHaveBeenCalledWith({ pending: textsPending, action: 'reject' });
        });

        it('should keep what is typed when the requests are loaded again', () => {
            setup();
            spectator.typeInElement('Описание без ошибки', newTitle);

            spectator.setInput('pending', { ...textsPending, picture: { ...mockPicture, source: 'Открытка' } });

            expect(spectator.query(newTitle)).toHaveValue('Описание без ошибки');
        });

        it('should send the source the picture has by now when the request brings none', () => {
            const oldRequest = { ...textsPending, source: undefined };
            setup({ ...oldRequest, picture: { ...mockPicture, source: 'Открытка' } });
            spectator.setInput('pending', { ...oldRequest, picture: { ...mockPicture, source: 'Открытка 1912 года' } });

            spectator.typeInElement('Описание без ошибки', newTitle);
            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    correction: { title: 'Описание без ошибки', source: 'Открытка 1912 года' },
                }),
            );
        });

        it('should not send what is typed in a field that is gone', () => {
            setup();
            spectator.typeInElement('Вид', newTitle);
            spectator.setInput('pending', {
                ...textsPending,
                picture: { ...mockPicture, title: 'Новое описание' },
            });
            expect(spectator.query(newTitle)).toBeNull();

            spectator.typeInElement('Архив музея, ф. 7', newSource);
            spectator.click(approve);

            expect(actionSpy).toHaveBeenCalledWith(
                expect.objectContaining({ correction: { title: 'Новое описание', source: 'Архив музея, ф. 7' } }),
            );
        });

        it('should take no typing while the decision is on its way', () => {
            setup();

            spectator.setInput('isBusy', true);

            expect(spectator.query<HTMLTextAreaElement>(newTitle)?.readOnly).toBe(true);
            expect(spectator.query<HTMLTextAreaElement>(newSource)?.readOnly).toBe(true);
        });

        it('should give the fields ids no other request on the page has', () => {
            setup();

            expect(spectator.query(newTitle)?.id).toContain(String(textsPending.id));
        });
    });
});
