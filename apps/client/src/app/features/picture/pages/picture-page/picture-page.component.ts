import { AuthService } from '../../../../services/auth/auth.service';
import { PictureLightboxService } from '../../../../services/pictures/picture-lightbox.service';
import { PictureRowComponent } from '../../components/picture-row/picture-row.component';
import { PictureSearchBarComponent } from '../../components/picture-search-bar/picture-search-bar.component';
import { outerRowHeight } from '../../services/picture-row-builder';
import { PictureStateService } from '../../services/picture-state.service';
import { isPlatformBrowser } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    OnInit,
    PLATFORM_ID,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { LoggerService } from '@drevo-web/core';
import { Picture } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { IconComponent } from '@drevo-web/ui/icon';
import { MODAL_DATA, ModalData } from '@drevo-web/ui/modal';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { VirtualScrollerComponent, VirtualScrollerItemDirective } from '@drevo-web/ui/virtual-scroller';
import { debounceTime, Subject } from 'rxjs';

/** A page of pictures is only a few rows, so the scroller's default of five items would ask for the next at once. */
const LOAD_MORE_THRESHOLD_ROWS = 2;

@Component({
    selector: 'app-pictures-page',
    imports: [
        ButtonComponent,
        IconComponent,
        PictureSearchBarComponent,
        PictureRowComponent,
        SpinnerComponent,
        VirtualScrollerComponent,
        VirtualScrollerItemDirective,
    ],
    providers: [PictureStateService],
    templateUrl: './picture-page.component.html',
    styleUrl: './picture-page.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PicturePageComponent implements OnInit {
    private readonly state = inject(PictureStateService);
    private readonly lightboxService = inject(PictureLightboxService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly logger = inject(LoggerService).withContext('PicturesComponent');
    private readonly modalData = inject<ModalData<undefined, string>>(MODAL_DATA, { optional: true });
    private readonly platformId = inject(PLATFORM_ID);
    private readonly user = toSignal(inject(AuthService).user$);
    private readonly resizeSubject = new Subject<number>();
    private resizeObserver: ResizeObserver | undefined;

    private readonly galleryContainer = viewChild<ElementRef<HTMLElement>>('galleryContainer');

    readonly loadMoreThreshold = LOAD_MORE_THRESHOLD_ROWS;
    readonly isSelectMode = !!this.modalData;
    /** Not from the picker: the form would take the reader away from the text they are writing. */
    protected readonly canAdd = computed(() => !this.isSelectMode && (this.user()?.permissions.canEdit ?? false));
    readonly isLoading = this.state.isLoading;
    readonly isLoadingMore = this.state.isLoadingMore;
    readonly rows = this.state.rows;
    readonly totalRows = this.state.totalRows;
    readonly hasResults = this.state.hasResults;
    readonly showNoResults = this.state.showNoResults;
    readonly trackByFn = this.state.trackByFn;
    readonly rowSize = outerRowHeight;

    constructor() {
        this.destroyRef.onDestroy(() => {
            this.resizeObserver?.disconnect();
        });

        // React to gallery container appearing/disappearing in DOM (inside @if)
        effect(() => {
            const container = this.galleryContainer();
            this.resizeObserver?.disconnect();
            if (container) {
                this.observeResize(container.nativeElement);
            }
        });
    }

    ngOnInit(): void {
        this.resizeSubject
            .pipe(debounceTime(150), takeUntilDestroyed(this.destroyRef))
            .subscribe(width => this.state.onContainerResize(width));

        this.state.init();
    }

    onSearchChange(value: string): void {
        this.state.onSearchChange(value);
    }

    onLoadMore(): void {
        this.state.loadMore();
    }

    onPictureClick(picture: Picture): void {
        if (this.isSelectMode) {
            this.logger.info('Picture selected', { id: picture.id });
            this.modalData?.close(`@${picture.id}@`);
        } else {
            this.logger.info('Opening lightbox', { id: picture.id });
            this.lightboxService.open(picture.id);
        }
    }

    private observeResize(element: HTMLElement): void {
        if (!isPlatformBrowser(this.platformId)) {
            return;
        }

        // Observe the CDK viewport inside the scrolling host: its width leaves out the native
        // scrollbar the host falls back to when the overlay one cannot be drawn
        const viewport = element.querySelector('cdk-virtual-scroll-viewport') ?? element;

        this.resizeObserver = new ResizeObserver(entries => {
            const entry = entries.at(0);
            if (entry) {
                this.resizeSubject.next(Math.floor(entry.contentRect.width));
            }
        });
        this.resizeObserver.observe(viewport);
    }
}
