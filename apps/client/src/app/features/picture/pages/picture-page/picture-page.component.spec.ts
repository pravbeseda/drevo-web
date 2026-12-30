import { AuthService } from '../../../../services/auth/auth.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { SidebarActionComponent } from '../../../../shared/components/sidebar-action/sidebar-action.component';
import { PictureStateService } from '../../services/picture-state.service';
import { PicturePageComponent } from './picture-page.component';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { User } from '@drevo-web/shared';
import { createMockUser } from '@drevo-web/shared/testing';
import { MODAL_DATA } from '@drevo-web/ui/modal';
import { VirtualScrollerComponent } from '@drevo-web/ui/virtual-scroller';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { BehaviorSubject } from 'rxjs';

jest.mock('overlayscrollbars', () => ({ OverlayScrollbars: jest.fn(() => ({ destroy: jest.fn() })) }));

const user = new BehaviorSubject<User | undefined>(undefined);
/** There only while the page is a picker. */
let modalData: object | undefined;

describe('PicturesPageComponent', () => {
    let spectator: Spectator<PicturePageComponent>;

    const mockState = {
        init: jest.fn(),
        onSearchChange: jest.fn(),
        onContainerResize: jest.fn(),
        loadMore: jest.fn(),
        isLoading: jest.fn(),
        isLoadingMore: jest.fn(),
        rows: jest.fn(),
        totalRows: jest.fn(),
        hasResults: jest.fn(),
        showNoResults: jest.fn(),
        trackByFn: jest.fn((_index: number) => ''),
    };

    const resetMockDefaults = (): void => {
        mockState.isLoading.mockReturnValue(false);
        mockState.isLoadingMore.mockReturnValue(false);
        mockState.rows.mockReturnValue([]);
        mockState.totalRows.mockReturnValue(0);
        mockState.hasResults.mockReturnValue(false);
        mockState.showNoResults.mockReturnValue(false);
    };

    const createComponent = createComponentFactory({
        component: PicturePageComponent,
        componentProviders: [{ provide: PictureStateService, useValue: mockState }],
        providers: [
            mockLoggerProvider(),
            mockProvider(PictureLightboxService),
            { provide: AuthService, useValue: { user$: user } },
            { provide: MODAL_DATA, useFactory: () => modalData },
        ],
        detectChanges: false,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        resetMockDefaults();
        user.next(createMockUser());
        spectator = createComponent();
    });

    it('should create', () => {
        expect(spectator.component).toBeTruthy();
    });

    it('should call state.init on ngOnInit', () => {
        spectator.detectChanges();
        expect(mockState.init).toHaveBeenCalled();
    });

    it('should delegate search to state service', () => {
        spectator.detectChanges();
        spectator.component.onSearchChange('храм');
        expect(mockState.onSearchChange).toHaveBeenCalledWith('храм');
    });

    it('should delegate loadMore to state service', () => {
        spectator.detectChanges();
        spectator.component.onLoadMore();
        expect(mockState.loadMore).toHaveBeenCalled();
    });

    describe('with results on screen', () => {
        const originalResizeObserver = globalThis.ResizeObserver;

        beforeEach(() => {
            globalThis.ResizeObserver = jest.fn(() => ({
                observe: jest.fn(),
                unobserve: jest.fn(),
                disconnect: jest.fn(),
            }));
        });

        afterEach(() => {
            globalThis.ResizeObserver = originalResizeObserver;
        });

        it('should ask for the next page two rows before the end of the gallery', () => {
            mockState.hasResults.mockReturnValue(true);
            spectator.detectChanges();

            expect(spectator.query(VirtualScrollerComponent)?.loadMoreThreshold()).toBe(2);
        });
    });

    it('should show spinner when loading', () => {
        mockState.isLoading.mockReturnValue(true);
        spectator.detectChanges();
        expect(spectator.query('ui-spinner')).toBeTruthy();
    });

    it('should show no results message', () => {
        mockState.showNoResults.mockReturnValue(true);
        spectator.detectChanges();
        expect(spectator.query('.pictures-page__empty')).toBeTruthy();
    });

    describe('adding a picture', () => {
        const addAction = (): SidebarActionComponent | undefined =>
            spectator.queryAll(SidebarActionComponent).find(action => action.label() === 'Добавить иллюстрацию');

        it('should lead a reader who may edit to the form', () => {
            spectator.detectChanges();

            expect(addAction()?.link()).toBe('/pictures/new');
        });

        it('should not be offered to a reader who may not edit', () => {
            user.next(createMockUser({ permissions: { canEdit: false, canModerate: false, canAdmin: false } }));
            spectator.detectChanges();

            expect(addAction()).toBeUndefined();
        });

        describe('from the picker of the editor', () => {
            beforeAll(() => (modalData = { close: jest.fn() }));
            afterAll(() => (modalData = undefined));

            it('should not be offered over an unsaved text', () => {
                spectator.detectChanges();

                expect(spectator.component.isSelectMode).toBe(true);
                expect(addAction()).toBeUndefined();
            });
        });
    });

    it('should not be in select mode by default', () => {
        spectator.detectChanges();
        expect(spectator.component.isSelectMode).toBe(false);
    });
});
