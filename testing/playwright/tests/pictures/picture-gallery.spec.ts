import {
    test,
    expect,
    holdPictureImages,
    mockPicturesApi,
    mockPicturesEmpty,
    mockPicturesError,
    mockPictureImages,
} from '../../fixtures';
import { createPictureDtoList, createPicturesListResponse } from '../../mocks';
import { PictureGalleryPage } from '../../pages/picture-gallery.page';
import { Page } from '@playwright/test';

/** The pictures keep this clear of the scrollbar, and the button lines up with them. */
const EDGE_GAP_PX = 8;

test.describe('Picture gallery', () => {
    let gallery: PictureGalleryPage;

    test.describe('Gallery display', () => {
        test.beforeEach(async ({ authenticatedPage: page }) => {
            await mockPictureImages(page);
            await mockPicturesApi(page);
            gallery = new PictureGalleryPage(page);
            await page.goto('/pictures');
            await gallery.waitForReady();
        });

        test('shows search bar', async () => {
            await expect(gallery.searchBar).toBeVisible();
        });

        test('keeps the button to add a picture beside the search, at the right edge, and no side panel', async () => {
            await expect(gallery.addPicture).toBeInViewport({ ratio: 1 });

            const { isRightOfSearch, fromRightEdge } = await gallery.addPictureLayout();
            expect(isRightOfSearch).toBe(true);
            expect(fromRightEdge).toBeCloseTo(EDGE_GAP_PX, 0);
            await expect(gallery.sidePanelActions).toHaveCount(0);
        });

        test('shows picture cards after loading', async () => {
            await gallery.waitForGallery();
            const count = await gallery.cards.count();
            expect(count).toBeGreaterThan(0);
        });

        test('picture cards have thumbnail images', async () => {
            await gallery.waitForGallery();
            await expect(gallery.cards.first()).toBeVisible();
            await expect(gallery.firstCardImage).toBeVisible();
        });
    });

    test.describe('Search', () => {
        test('shows empty state when search has no results', async ({ authenticatedPage: page }) => {
            await mockPictureImages(page);
            await mockPicturesApi(page);
            gallery = new PictureGalleryPage(page);
            await page.goto('/pictures');
            await gallery.waitForReady();
            await gallery.waitForGallery();

            // Switch to empty results for search
            const emptyResponse = createPicturesListResponse([]);
            await mockPicturesApi(page, emptyResponse);

            await gallery.search('несуществующий запрос');

            await gallery.waitForEmpty();
            await expect(gallery.empty).toHaveText('Ничего не найдено');
        });

        test('shows results when search matches', async ({ authenticatedPage: page }) => {
            await mockPictureImages(page);
            await mockPicturesApi(page);
            gallery = new PictureGalleryPage(page);
            await page.goto('/pictures');
            await gallery.waitForReady();
            await gallery.waitForGallery();

            // Switch to filtered results
            const filtered = createPicturesListResponse(createPictureDtoList(3));
            await mockPicturesApi(page, filtered);

            await gallery.search('тест');

            await gallery.waitForGallery();
            const count = await gallery.cards.count();
            expect(count).toBeGreaterThan(0);
        });
    });

    test.describe('Empty state', () => {
        test('shows empty state when no pictures and search is active', async ({ authenticatedPage: page }) => {
            // The showNoResults computed requires searchQuery.length > 0
            // On initial load with empty query, neither gallery nor empty is shown
            await mockPictureImages(page);
            await mockPicturesEmpty(page);
            gallery = new PictureGalleryPage(page);
            await page.goto('/pictures');
            await gallery.waitForReady();

            // Type a search query to trigger showNoResults
            await gallery.search('поиск');

            await gallery.waitForEmpty();
            await expect(gallery.empty).toBeVisible();
        });
    });

    test.describe('Error handling', () => {
        test('does not crash on server error — shows no results', async ({ authenticatedPage: page }) => {
            await mockPictureImages(page);
            await mockPicturesError(page);
            gallery = new PictureGalleryPage(page);
            await page.goto('/pictures');
            await gallery.waitForReady();

            // After error, loading should stop and page should be visible
            await expect(gallery.loading).toBeHidden();
            await expect(gallery.root).toBeVisible();
            // Gallery should not appear (error fallback returns empty)
            await expect(gallery.gallery).toBeHidden();
        });
    });

    test.describe('Waiting for the images of the next page', () => {
        // setupPaginatedGallery numbers the second page after the first page's 50 pictures: folders 51 to 75
        const SECOND_PAGE_THUMBNAILS = /\/images\/thumbs\/folder(5[1-9]|6\d|7[0-5])\//;
        const SECOND_PAGE_SIZE = 25;
        const ROW_HEIGHT_PX = 208;

        test('keeps the spinner on and the page out of the list until they have loaded', async ({
            authenticatedPage: page,
        }) => {
            gallery = await setupPaginatedGallery(page, { firstPageSize: 50 });
            const thumbnails = await holdPictureImages(page, SECOND_PAGE_THUMBNAILS);
            const heightWithFirstPage = await gallery.scrollHeight();

            await gallery.scrollToBottom();

            await expect.poll(() => thumbnails.heldCount()).toBe(SECOND_PAGE_SIZE);
            await expect(gallery.loadingMore).toBeVisible();
            // The spinner sits in the scrolled area and adds less than a row; a page would add several rows
            const heightWhileWaiting = await gallery.scrollHeight();
            expect(heightWhileWaiting).toBeLessThan(heightWithFirstPage + ROW_HEIGHT_PX);

            await thumbnails.release();

            await expect.poll(() => gallery.scrollHeight()).toBeGreaterThan(heightWhileWaiting);
            await expect(gallery.loadingMore).toBeHidden();
        });
    });

    test.describe('Scrolling', () => {
        test('moves the pictures exactly as far as the list scrolls', async ({ authenticatedPage: page }) => {
            gallery = await setupPaginatedGallery(page, { firstPageSize: 50, totalPages: 1 });

            const largestJump = await gallery.largestJumpWhileScrolling(2000);

            expect(largestJump).toBeLessThanOrEqual(1);
        });
    });

    test.describe('Pagination', () => {
        test('loads more pictures when scrolling to the bottom', async ({ authenticatedPage: page }) => {
            // 50 pictures on page 1 (~13 rows at standard viewport) ensures a scrollbar appears
            // and auto-load does not fire before the user scrolls
            gallery = await setupPaginatedGallery(page, { firstPageSize: 50 });

            const initialCount = await gallery.cards.count();

            await gallery.scrollToBottom();

            await expect(async () => {
                const count = await gallery.cards.count();
                expect(count).toBeGreaterThan(initialCount);
            }).toPass({ timeout: 5000 });
        });

        test('auto-loads more pictures on wide viewport when all fit without scrolling', async ({
            authenticatedPage: page,
        }) => {
            // Wide viewport: 2300x1100 — all 25 pictures fit, no scrollbar appears
            await page.setViewportSize({ width: 2300, height: 1100 });

            gallery = await setupPaginatedGallery(page);

            // On a wide screen, all 25 items fit without scroll.
            // The component should detect this and auto-load the next page.
            await expect(async () => {
                const totalCount = await gallery.cards.count();
                expect(totalCount).toBeGreaterThan(25);
            }).toPass({ timeout: 5000 });
        });

        test('a wheel flick stops at the end of the loaded pictures and loads one page after it', async ({
            authenticatedPage: page,
        }) => {
            let lastRequestedPage = 1;
            gallery = await setupPaginatedGallery(page, {
                firstPageSize: 50,
                totalPages: 20,
                onPageRequest: requested => (lastRequestedPage = Math.max(lastRequestedPage, requested)),
            });

            await gallery.flingToEnd();

            expect(lastRequestedPage).toBeLessThanOrEqual(2);
            await expect.poll(() => lastRequestedPage).toBeGreaterThanOrEqual(2);
        });
    });
});

async function setupPaginatedGallery(
    page: Page,
    options: { firstPageSize?: number; totalPages?: number; onPageRequest?: (page: number) => void } = {},
): Promise<PictureGalleryPage> {
    const firstPageSize = options.firstPageSize ?? 25;
    const totalPages = options.totalPages ?? 2;
    const nextPageSize = 25;
    const total = firstPageSize + (totalPages - 1) * nextPageSize;

    const firstPageItems = createPictureDtoList(firstPageSize, 1);
    const firstPageResponse = createPicturesListResponse(firstPageItems, { total, pageSize: firstPageSize });

    await mockPictureImages(page);

    await page.route(/\/api\/v2\/pictures(\?.*)?$/, route => {
        const requested = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
        options.onPageRequest?.(requested);
        if (requested === 1) {
            return route.fulfill({ json: firstPageResponse });
        }
        const items = createPictureDtoList(nextPageSize, firstPageSize + (requested - 2) * nextPageSize + 1);
        const response = createPicturesListResponse(items, { total, page: requested, totalPages });
        return route.fulfill({ json: response });
    });

    const galleryPage = new PictureGalleryPage(page);
    await page.goto('/pictures');
    await galleryPage.waitForReady();
    await galleryPage.waitForGallery();
    return galleryPage;
}
