import { MatTooltip } from '@angular/material/tooltip';
import { provideRouter } from '@angular/router';
import { createComponentFactory, createHostFactory, Spectator, SpectatorHost } from '@ngneat/spectator/jest';
import { IconButtonComponent } from './icon-button.component';

describe('IconButtonComponent', () => {
    let spectator: Spectator<IconButtonComponent>;

    const createComponent = createComponentFactory({
        component: IconButtonComponent,
        providers: [provideRouter([])],
    });

    describe('button mode', () => {
        beforeEach(() => {
            spectator = createComponent({
                props: { icon: 'settings' },
            });
        });

        it('should create', () => {
            expect(spectator.component).toBeTruthy();
        });

        it('should render a button', () => {
            expect(spectator.query('button')).toBeTruthy();
            expect(spectator.query('a')).toBeFalsy();
        });

        it('should emit clicked event on click', () => {
            const clickedSpy = jest.fn();
            spectator.component.clicked.subscribe(clickedSpy);

            spectator.click('button');

            expect(clickedSpy).toHaveBeenCalled();
        });

        it('should display the icon', () => {
            expect(spectator.component.icon()).toBe('settings');
        });

        it('should have label as aria-label', () => {
            spectator.setInput('label', 'Settings');

            expect(spectator.query('button')?.getAttribute('aria-label')).toBe('Settings');
        });

        it('should put testId on the button itself, so a consumer test can click it', () => {
            spectator.setInput('testId', 'remove-item');

            expect(spectator.query('button')?.getAttribute('data-testid')).toBe('remove-item');
        });

        it('should disable button when disabled input is true', () => {
            spectator.setInput('disabled', true);

            expect(spectator.query('button')?.hasAttribute('disabled')).toBe(true);
        });

        it('should render mat-icon with correct icon name', () => {
            const icon = spectator.query('mat-icon');

            expect(icon?.textContent?.trim()).toBe('settings');
        });

        it('should have matTooltip with label text', () => {
            spectator.setInput('label', 'Settings');

            const tooltipDirective = spectator.query('span', {
                read: MatTooltip,
            });

            expect(tooltipDirective).toBeTruthy();
            expect(tooltipDirective?.message).toBe('Settings');
        });

        it('should show tooltip even when button is disabled', () => {
            spectator.setInput('label', 'Settings');
            spectator.setInput('disabled', true);

            const tooltipDirective = spectator.query('span', {
                read: MatTooltip,
            });

            expect(tooltipDirective).toBeTruthy();
            expect(tooltipDirective?.message).toBe('Settings');
            expect(tooltipDirective?.disabled).toBe(false);
        });
    });

    describe('avatar', () => {
        const control = (): Element | null => spectator.query('[data-testid="account"]');

        it('should draw the initials of the named person instead of the icon', () => {
            spectator = createComponent({
                props: { icon: 'account_circle', avatar: 'Андрей Петров', testId: 'account' },
            });

            expect(control()).toHaveExactTrimmedText('АП');
        });

        it('should fall back to the icon while there is no name', () => {
            spectator = createComponent({ props: { icon: 'account_circle', avatar: '', testId: 'account' } });

            expect(control()).toHaveExactTrimmedText('account_circle');
        });

        it('should be drawn on a link as well', () => {
            spectator = createComponent({
                props: { icon: 'account_circle', avatar: 'Андрей Петров', link: '/users/petrov', testId: 'account' },
            });

            expect(control()).toHaveAttribute('href', '/users/petrov');
            expect(control()).toHaveExactTrimmedText('АП');
        });
    });

    describe('link mode', () => {
        beforeEach(() => {
            spectator = createComponent({
                props: {
                    icon: 'difference',
                    label: 'View diff',
                    link: ['/history/diff', 42],
                },
            });
        });

        it('should render an anchor instead of a button', () => {
            expect(spectator.query('a')).toBeTruthy();
            expect(spectator.query('button')).toBeFalsy();
        });

        it('should set routerLink href', () => {
            expect(spectator.query('a')?.getAttribute('href')).toBe('/history/diff/42');
        });

        it('should put testId on the anchor', () => {
            spectator.setInput('testId', 'open-diff');

            expect(spectator.query('a')?.getAttribute('data-testid')).toBe('open-diff');
        });

        it('should have aria-label on anchor', () => {
            expect(spectator.query('a')?.getAttribute('aria-label')).toBe('View diff');
        });

        it('should render mat-icon inside anchor', () => {
            const icon = spectator.query('a mat-icon');

            expect(icon?.textContent?.trim()).toBe('difference');
        });

        it('should have matTooltip with label text', () => {
            const tooltipDirective = spectator.query('span', {
                read: MatTooltip,
            });

            expect(tooltipDirective?.message).toBe('View diff');
        });
    });

    describe('disabled link', () => {
        beforeEach(() => {
            spectator = createComponent({
                props: {
                    icon: 'difference',
                    label: 'View diff',
                    link: ['/history/diff', 42],
                    disabled: true,
                },
            });
        });

        it('should render a disabled button instead of a link when disabled is true', () => {
            expect(spectator.query('a')).toBeFalsy();
            expect(spectator.query('button')).toBeTruthy();
            expect(spectator.query('button')?.hasAttribute('disabled')).toBe(true);
        });
    });

    describe('aria-label on the host', () => {
        let host: SpectatorHost<IconButtonComponent>;

        const createHost = createHostFactory({
            component: IconButtonComponent,
            providers: [provideRouter([])],
        });

        const tooltip = (): MatTooltip | null => host.query('span', { read: MatTooltip });

        it('should name the button with it, without a tooltip', () => {
            host = createHost('<ui-icon-button icon="close" aria-label="Закрыть" testId="close" />');

            expect(host.query('[data-testid="close"]')?.getAttribute('aria-label')).toBe('Закрыть');
            expect(tooltip()?.message).toBe('');
        });

        it('should not leave it on the host, where no role reads it', () => {
            host = createHost('<ui-icon-button icon="close" aria-label="Закрыть" />');

            expect(host.element.hasAttribute('aria-label')).toBe(false);
        });

        it('should take precedence over label, which still drives the tooltip', () => {
            host = createHost(
                '<ui-icon-button icon="close" label="Закрыть окно" aria-label="Закрыть" testId="close" />',
            );

            expect(host.query('[data-testid="close"]')?.getAttribute('aria-label')).toBe('Закрыть');
            expect(tooltip()?.message).toBe('Закрыть окно');
        });

        it('should name the anchor with it', () => {
            host = createHost(
                '<ui-icon-button icon="open_in_new" link="/pictures" aria-label="Открыть" testId="open" />',
            );

            expect(host.query('[data-testid="open"]')?.getAttribute('aria-label')).toBe('Открыть');
        });
    });
});
