import { BasePage } from './base.page';
import { expect, JSHandle } from '@playwright/test';

export class LayoutPage extends BasePage {
    // Header
    readonly header = this.page.getByTestId('header');
    readonly titleHeading = this.page.getByTestId('page-title');
    readonly titleInput = this.page.getByTestId('page-title-input');
    readonly hamburgerButton = this.page.getByTestId('hamburger-button');
    /** Stands in for the menu on a phone, on a page that replaced its list. */
    readonly backButton = this.page.getByTestId('back-button');

    // Search
    readonly searchButton = this.page.getByTestId('search-button');
    readonly searchContainer = this.page.getByTestId('search-container');

    // Account dropdown
    readonly accountButton = this.page.getByTestId('account-button');
    readonly accountAvatar = this.accountButton.getByTestId('icon-button-avatar');
    readonly userName = this.page.getByTestId('user-name');
    readonly userRole = this.page.getByTestId('user-role');
    readonly logoutButton = this.page.getByTestId('logout-button');
    readonly downloadLogsButton = this.page.getByTestId('download-logs-button');

    // Theme toggle
    readonly themeToggle = this.page.getByTestId('theme-toggle');
    readonly htmlElement = this.page.locator('html');

    // Font scale — elements to click
    readonly fontScaleToggle = this.page.getByTestId('font-scale-toggle');
    readonly fontScalePopup = this.page.getByTestId('font-scale-popup');
    readonly fontScaleValue = this.page.getByTestId('font-scale-value');
    readonly fontScaleDecrease = this.page.getByTestId('font-scale-decrease');
    readonly fontScaleIncrease = this.page.getByTestId('font-scale-increase');
    readonly fontScaleReset = this.page.getByTestId('font-scale-reset');

    // Sidebar
    readonly sidebar = this.page.getByTestId('sidebar');
    readonly navItems = this.sidebar.getByTestId('nav-item');

    async waitForReady(): Promise<void> {
        await this.header.waitFor({ state: 'visible' });
    }

    /**
     * Wait until the auth check has settled. The account button replaces its
     * disabled loading twin once `/api/auth/me` answers, so a negative
     * assertion about a permission cannot pass merely by running too early.
     */
    async waitForAuthReady(): Promise<void> {
        await this.accountButton.waitFor({ state: 'visible' });
    }

    /**
     * Wait until the title is actually renamable. The header renders before the
     * auth and article requests resolve, and a click that lands earlier is
     * dropped by the component instead of being retried.
     */
    async expectTitleEditable(): Promise<void> {
        await expect(this.titleHeading).toHaveClass(/page-title--editable/);
    }

    /**
     * Make the nav items reachable. On mobile the sidebar is a drawer that starts closed;
     * on desktop it is already expanded and this is a no-op.
     */
    async openSidebarOnMobile(isMobile: boolean): Promise<void> {
        if (!isMobile) {
            return;
        }
        await this.hamburgerButton.click();
        await this.expectSidebarExpanded();
    }

    /** Get a nav item by the start of its aria-label: an item with a badge appends the count to it */
    navItem(label: string) {
        return this.sidebar.locator(`[data-testid="nav-item"][aria-label^="${label}"]`);
    }

    navBadge(label: string) {
        return this.navItem(label).getByTestId('nav-badge');
    }

    private readonly layoutRoot = this.page.locator('.layout');
    private readonly fontScaleBackdrop = this.page.locator('.font-scale-backdrop');

    /** Assert sidebar is expanded (retries until true or timeout). */
    async expectSidebarExpanded(): Promise<void> {
        await expect(this.layoutRoot).not.toHaveClass(/sidebar-collapsed/);
    }

    /** Assert sidebar is collapsed (retries until true or timeout). */
    async expectSidebarCollapsed(): Promise<void> {
        await expect(this.layoutRoot).toHaveClass(/sidebar-collapsed/);
    }

    async expectDarkTheme(): Promise<void> {
        await expect(this.htmlElement).toHaveClass(/dark-theme/);
    }

    async expectLightTheme(): Promise<void> {
        await expect(this.htmlElement).not.toHaveClass(/dark-theme/);
        await expect(this.htmlElement).toHaveClass(/light-theme/);
    }

    /**
     * Resolve CSS custom properties to the `rgb()` colours the browser paints, so a
     * token and a Material system token that points at it compare equal.
     */
    async readColors(properties: readonly string[]): Promise<Record<string, string>> {
        return this.page.evaluate(names => {
            const probe = document.createElement('div');
            document.body.append(probe);
            const colors = Object.fromEntries(
                names.map(name => {
                    probe.style.color = `var(${name})`;
                    return [name, getComputedStyle(probe).color];
                }),
            );
            probe.remove();
            return colors;
        }, properties);
    }

    /** Record the elements that start fading their background from now on. */
    async recordBackgroundFades(): Promise<JSHandle<string[]>> {
        return this.page.evaluateHandle(() => {
            const fades: string[] = [];
            document.addEventListener('transitionrun', ({ propertyName, target }) => {
                if (propertyName === 'background-color' && target instanceof Element) {
                    fades.push([target.localName, ...target.classList].join('.'));
                }
            });
            return fades;
        });
    }

    /** Open the account dropdown menu */
    async openAccountMenu(): Promise<void> {
        await this.accountButton.click();
    }

    /** How far the centre of the avatar is from the centre of the account button it is drawn on. */
    async accountAvatarOffset(): Promise<{ readonly x: number; readonly y: number }> {
        const button = await this.accountButton.boundingBox();
        const avatar = await this.accountAvatar.boundingBox();
        if (!button || !avatar) throw new Error('The account button is not laid out');
        return {
            x: avatar.x + avatar.width / 2 - (button.x + button.width / 2),
            y: avatar.y + avatar.height / 2 - (button.y + button.height / 2),
        };
    }

    /** Close the account dropdown via Escape key */
    async closeAccountMenu(): Promise<void> {
        await this.page.keyboard.press('Escape');
    }

    /** Open account dropdown and click logout */
    async clickLogout(): Promise<void> {
        await this.openAccountMenu();
        await this.logoutButton.click();
    }

    /** Click the search icon to open the search modal */
    async openSearch(): Promise<void> {
        await this.searchButton.click();
        await this.searchContainer.waitFor({ state: 'visible' });
    }

    /** Open the font-scale popup */
    async openFontScalePopup(): Promise<void> {
        await this.fontScaleToggle.click();
        await this.fontScalePopup.waitFor({ state: 'visible' });
    }

    /** Close the font-scale popup by clicking the backdrop */
    async closeFontScalePopup(): Promise<void> {
        await this.fontScaleBackdrop.click();
        await this.fontScalePopup.waitFor({ state: 'hidden' });
    }
}
