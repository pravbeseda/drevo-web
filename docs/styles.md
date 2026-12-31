# Styles and UI library

Detail behind the "Styles" section of [`AGENTS.md`](../AGENTS.md), plus the two libraries the canon does not describe: `libs/ui` and `libs/editor`.

Themes: `html` (light), `html.dark-theme` (dark). The switch repaints the page at once: no page region (`body`, the header, the sidebars, `.main`) puts a `transition` on its background. Chrome can leave a scroll container painted in the old theme when its background fades, and `tests/layout/theme.spec.ts` fails on such a fade.

The first frame is painted in the right theme too. An inline script in `apps/client/src/index.html` picks it — the saved one, or the system one when nothing is saved — and `ThemeService` takes it over from the class on `<html>`. The production build also keeps critical-CSS inlining off (`inlineCritical` in `apps/client/project.json`): inlining keeps only the rules that match the served HTML, which has no theme class yet, and so drops the dark theme.

## Color tokens

Every colour comes from a `--themed-*` variable in `libs/ui/src/lib/styles/_theme-colors.scss`:

```scss
background: var(--themed-primary-bg);
color: var(--themed-text-secondary);
```

Stylelint enforces this in `pnpm lint:styles`: hex values, named colours and `rgb()`/`hsl()`-family functions fail anywhere, properties ending in `color` plus `fill`/`stroke` take nothing but a `--themed-*` variable, and reading a `var(--mat-*)` fails in any property. Material tokens are only ever written to — `libs/ui` assigns them `--themed-*` values, which is how the theme reaches Material. The light theme's neutral surfaces go the same way: `apps/client/src/styles.scss` points Material's `surface*`, `on-surface` and `outline*` system tokens at the `--themed-*` paper palette and its `primary` at the link ink, and the Playwright spec `tests/layout/theme.spec.ts` checks that they agree, that text, links and avatar initials clear WCAG AA — the avatar check in the dark theme too — and that the forum feed is no darker than the header, with its bubbles standing out from it. The light accents are muted to suit the paper — the non-Material `$ink-*`, `$cherry-*`, `$olive-*`, `$sage-*` and `$avatar-*` colours in `_palette.scss` — rather than taken from Material's saturated ramps. A colour with no token yet gets one added to `_theme-colors.scss` in the same change.

The palette sources and the image overlays are the exceptions, listed as overrides in `.stylelintrc.json`. An overlay sits on top of a picture and needs a fixed dark translucent background so white text stays readable over any image, whatever the theme — those hard-coded colours are intentional and carry an `// Intentional:` comment. Do not "fix" them.

## Size tokens

All size tokens live in `libs/ui/src/lib/styles/_tokens.scss`:

- **Breakpoints**: `$breakpoint-tablet: 768px`, `$breakpoint-desktop: 1024px` — the values are repeated deliberately, because `@drevo-web/ui/constants` → `breakpoints` has to agree with them
- **Layout**: `$header-height`, `$sidebar-width`, `$sidebar-collapsed-width` — read the current values from `_tokens.scss`; they are not restated here, so they cannot go stale here

Never define local CSS custom properties for sizes in component styles — add a new token to `_tokens.scss`.

Modals get their flex layout from `.ui-modal-panel` in `libs/ui/src/lib/styles/_modal.scss`. What a modal accepts is the `ModalConfig` interface in `libs/ui/src/lib/modal/models/modal.types.ts` — read it there rather than from a list here. Two things that interface does not tell you: `maxHeight` is absent from it because `ModalService` sets it from `position` alone (`90vh` for a centered dialog, `66.67vh` for a bottom sheet, `100dvh` for a fullscreen one), and a `position` other than `center` also changes the width defaults to `100vw` instead of `500px` / `90vw` and adds its own class, `ui-modal-bottom-sheet` or `ui-modal-fullscreen`. A fullscreen modal also gets a height of `100dvh` from the service, and its class drops the border and the rounded corners. Size a bottom sheet or a fullscreen modal against those, not against the centered ones.

A scroll container gets the app's scrollbar — narrow, drawn over the content by OverlayScrollbars, shown while the pointer is over it and widened as the pointer reaches it — from the `uiScrollbar` directive, never from scrollbar rules of its own. The directive and `libs/ui/src/lib/styles/_scrollbar.scss` are the one place that decides how that scrollbar is drawn, so a change there reaches every consumer at once. The host stays the scrolling element, so `scrollTop` and `scrollTo()` keep working on it. The bars are drawn in a `.ui-scrollbar-slot` the directive puts first inside the host and sticks to its visible area, so they never hold the scrollable height open after the content shrinks. `ui-virtual-scroller` carries the directive itself, so a virtual list never needs it added.

Two panes the reader can resize share a `uiResizeHandle` placed between them: `[uiResizeHandle]="target"` on the handle resizes the element before it by drag or arrow keys, and remembers the size under `storageKey`. The size lands in `--ui-resize-size` on the target, so the target's own CSS decides where it applies — `width: var(--ui-resize-size, <default>)` — and its `min-*`/`max-*` (a percentage `max-*` included) bound the drag. The look is `libs/ui/src/lib/styles/_resize-handle.scss`; a layout that stacks the panes hides the handle itself.

## UI library (`libs/ui`)

Each folder of `libs/ui/src/lib` is its own entry point (`@drevo-web/ui/<folder>`), and the `@drevo-web/ui/*` paths in `tsconfig.base.json` are the live list — read it before building a component by hand. The library covers more than the obvious set: a tooltip, a line clamp, a side panel and a navigation progress bar are already there.

What the export names alone do not tell you:

| Component | Notes |
|-----------|-------|
| `ui-avatar` | Inputs: `name`, `size: 'sm' \| 'md' \| 'lg'`. Initials and a tone derived from the full name; `avatarNameColor(name)` colours that name's text in the same tone |
| `ui-icon-button` | `avatar` takes a person's name and draws their small avatar in place of `icon`, which stays for an empty name |
| `ui-badge` | Input: `value: number \| string` |
| `uiInView` | Emits each time its element scrolls into view; browser only |
| `ui-banner` | Content projection wrapper (flex column, border, background). Input: `tone: 'neutral' \| 'warning'` — a warning takes an orange border |
| `ui-status-icon` | Input: `ApprovalStatus` (`-1`/`0`/`1`) |
| `ui-tabs-group` | Ships the `TabGroup` and `TabGroupItem` interfaces |
| `ui-dropdown-menu` | Ships `uiDropdownMenuTrigger` and `ui-dropdown-menu-item` |
| `ui-virtual-scroller` | Ships the `uiVirtualScrollerItem` directive. The host is the scroll container, with the app scrollbar: give it a height and scroll it, not an ancestor. Content projected beside the item template follows the rows — a footer such as a retry. Rows whose heights the layout knows before rendering go through `itemSize`, a function of the item that must return its full height, margins included — the rows are then placed by it rather than measured; without it the list measures the rows as they render. It re-measures itself on its own resize, so a list shown again after `display: none` fills its height. A fast scroll asks for the next page only once it comes to rest, so wheel momentum stops at the end of what is loaded. A new `items` array is checked against the reader's position as well, so a list replaced while the reader sits at its end asks for the next page without a scroll |
| Modal | No selector — opened through `ModalService` |
| `formatDate` pipe | Date and time: "15 января 2025, 14:30" |

Angular Material stays inside `libs/ui`; the rest of the workspace consumes it through these components and the `--themed-*` tokens.

## Editor library (`libs/editor`)

CodeMirror 6 editor for wiki markup with syntax highlighting:

```html
<lib-editor
    [content]="wikiText"
    [linksStatus]="linksValidity"
    (contentChanged)="onEdit($event)"
    (updateLinksEvent)="validateLinks($event)" />
```

- `WikiHighlighterService` does the highlighting with link validation
- SSR-safe: checks `EditorFactoryService.isServer()` before creating the `EditorView`
- Emits `updateLinksEvent` with the article's links for async validation
