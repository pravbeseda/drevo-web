import { test, expect, mockUserProfile } from '../../fixtures';
import { LayoutPage } from '../../pages/layout.page';
import { UserProfilePage } from '../../pages/user-profile.page';
import { createUserProfileDto, mockUsers } from '../../mocks';

test.describe('Header — account dropdown', () => {
    let layout: LayoutPage;

    test.beforeEach(async ({ authenticatedPage: page }) => {
        layout = new LayoutPage(page);
        await page.goto('/');
        await layout.waitForReady();
        await layout.openAccountMenu();
    });

    test('draws the user’s avatar on the button, in its centre', async () => {
        await expect(layout.accountAvatar).toHaveText('TU');

        const offset = await layout.accountAvatarOffset();
        expect(offset.x).toBeCloseTo(0, 0);
        expect(offset.y).toBeCloseTo(0, 0);
    });

    test('shows user name', async () => {
        await expect(layout.userName).toBeVisible();
        await expect(layout.userName).toHaveText(mockUsers.authenticated.name);
    });

    test('shows role label', async () => {
        await expect(layout.userRole).toBeVisible();
        await expect(layout.userRole).toHaveText('Пользователь');
    });

    test('opens the user’s profile page on a click on the name', async ({ authenticatedPage: page }) => {
        const { login, name } = mockUsers.authenticated;
        await mockUserProfile(page, createUserProfileDto({ login, name }));
        const profile = new UserProfilePage(page);

        await layout.userName.click();

        await expect(page).toHaveURL(new RegExp(`/users/${login}$`));
        await expect(profile.name).toHaveText(name);
        await expect(layout.userName).toBeHidden();
    });

    test('closes dropdown on Escape', async () => {
        await layout.closeAccountMenu();
        await expect(layout.userName).toBeHidden();
    });

    test('shows download-logs and logout items', async () => {
        await expect(layout.logoutButton).toBeVisible();
        await expect(layout.downloadLogsButton).toBeVisible();
    });
});
