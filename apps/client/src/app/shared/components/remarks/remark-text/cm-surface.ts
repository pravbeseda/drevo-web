import { TextChange } from '../../../helpers/align-diff';
import { CmPanes } from '../../cm-diff-editor/cm-diff-editor.component';
import { ComparedTexts, findCompared, quoteOfCompared } from './compared-places';
import { clearMarks, createBadge, findMarks, frameMarks, markClasses, NO_BADGE, paintMark } from './page-marks';
import { selectedOf, TextChunk } from './page-text';
import { FoundWords, MarkLook, RemarkSurface, TextMark } from './remark-surface';
import { getChunks, uncollapseUnchanged } from '@codemirror/merge';
import { Compartment, Range as CmRange, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { RemarkQuote } from '@drevo-web/shared';
import { TextRange } from '@drevo-web/shared/places';

// CodeMirror's own class names, which are the one way to what it draws of the old text in the unified mode:
// whole lines over the new ones, or the removed words within a line.
const OLD_LINES_SELECTOR = '.cm-deletedChunk';
const OLD_LINE_SELECTOR = '.cm-deletedLine';
const REMOVED_SELECTOR = `${OLD_LINES_SELECTOR}, .cm-line .cm-deletedText`;

/** A stretch of an editor's own text to mark. */
interface MarkPart extends TextRange {
    readonly mark: TextMark;
    readonly hasBadge: boolean;
}

interface RemovedElement {
    readonly element: HTMLElement;
    /** Where it stands in the newer text: the editor may take an element for another of the same words. */
    readonly at: number;
}

const setDecorations = StateEffect.define<DecorationSet>();

/**
 * The comparison in CodeMirror. What an editor shows of its own text is marked by decorations. In the unified
 * mode the old text is in widgets, which no decoration reaches: there the marks are put into the elements,
 * again each time the editor has drawn itself.
 */
export class CmSurface implements RemarkSurface {
    private readonly changes: readonly TextChange[];
    private readonly extension = new Compartment();
    private isInstalled = false;
    private oldLinesRead: readonly TextRange[] | undefined;

    private marks: readonly TextMark[] = [];
    private focusedKey: string | undefined;
    private onBadgePressed: (key: string) => void = () => undefined;
    /** The elements of removed words the marks were put into last. */
    private painted: readonly RemovedElement[] | undefined;
    /** Its words are to be brought up once the editor has drawn the lines they stand in. */
    private awaitedKey: string | undefined;

    constructor(
        private readonly panes: CmPanes,
        private readonly texts: ComparedTexts,
    ) {
        this.changes = readChanges(panes.newer);
    }

    find(quote: RemarkQuote): FoundWords | undefined {
        return findCompared(quote, this.texts, this.changes);
    }

    paint(marks: readonly TextMark[], onBadgePressed: (key: string) => void): ReadonlySet<string> {
        this.install();
        this.marks = marks;
        this.onBadgePressed = onBadgePressed;
        this.decorate();
        return new Set(marks.map(({ key }) => key));
    }

    frame(key: string | undefined): void {
        if (key !== this.focusedKey) {
            this.focusedKey = key;
            this.decorate();
        }
    }

    show(key: string): void {
        const mark = this.marks.find(one => one.key === key);
        if (!mark) {
            return;
        }
        if (!mark.isOlder) {
            this.unfold(mark);
            scrollTo(this.panes.newer, mark.from);
        } else if (this.panes.older) {
            scrollTo(this.panes.older, mark.from);
        } else if (!this.scrollToRemoved(key)) {
            this.awaitedKey = key;
            scrollTo(this.panes.newer, mark.order);
        }
    }

    read(_: Selection, range: Range): RemarkQuote | undefined {
        const { newer, older } = this.panes;
        const isIn = (view: EditorView): boolean => view.contentDOM.contains(range.commonAncestorContainer);
        if (older && isIn(older)) {
            return quoteOfCompared({ older: rangeInEditor(older, range) }, this.texts, this.changes);
        }
        if (!isIn(newer)) {
            return undefined;
        }
        return quoteOfCompared(
            { older: selectedOf(this.readRemoved(), range), newer: rangeInEditor(newer, range) },
            this.texts,
            this.changes,
        );
    }

    clear(): void {
        this.marks = [];
        this.awaitedKey = undefined;
        if (this.isInstalled) {
            this.isInstalled = false;
            this.editors().forEach(view => view.dispatch({ effects: this.extension.reconfigure([]) }));
        }
        this.removedElements().forEach(clearMarks);
    }

    private editors(): readonly EditorView[] {
        const { newer, older } = this.panes;
        return older ? [newer, older] : [newer];
    }

    private install(): void {
        if (this.isInstalled) {
            return;
        }
        this.isInstalled = true;
        const decorations = StateField.define<DecorationSet>({
            create: () => Decoration.none,
            update: (current, { effects }) => effects.find(effect => effect.is(setDecorations))?.value ?? current,
            provide: field => EditorView.decorations.from(field),
        });
        const redraw = EditorView.updateListener.of(() => this.paintRemoved());
        this.editors().forEach(view =>
            view.dispatch({ effects: StateEffect.appendConfig.of(this.extension.of([decorations, redraw])) }),
        );
    }

    private decorate(): void {
        this.painted = undefined;
        this.editors().forEach(view => {
            const parts = this.marks.flatMap(mark => this.partsIn(view, mark));
            view.dispatch({ effects: setDecorations.of(this.toDecorations(parts, view.state.doc.length)) });
        });
    }

    /** What of a mark stands in the editor's own text. */
    private partsIn(view: EditorView, mark: TextMark): readonly MarkPart[] {
        const { older } = this.panes;
        if (!mark.isOlder || older) {
            return (view === older) === (mark.isOlder ?? false) ? [{ ...mark, mark, hasBadge: true }] : [];
        }
        return this.besideRemoved(mark).map(({ toA, fromB, toB }) => ({
            from: fromB,
            to: toB,
            mark,
            hasBadge: toA === mark.to,
        }));
    }

    /** What is left of removed words in the newer text. Lines drawn over the new ones have all of the words in themselves. */
    private besideRemoved({ unchanged = [] }: TextMark): readonly TextChange[] {
        return unchanged.filter(({ fromA, toA }) => !this.oldLines().some(({ from, to }) => from < toA && fromA < to));
    }

    private toDecorations(parts: readonly MarkPart[], length: number): DecorationSet {
        const ranges = parts
            .filter(({ from, to }) => from < to && to <= length)
            .flatMap(({ from, to, mark, hasBadge }): readonly CmRange<Decoration>[] => [
                Decoration.mark({
                    tagName: 'mark',
                    class: markClasses(mark, mark.key === this.focusedKey).join(' '),
                    attributes: { 'data-key': mark.key },
                }).range(from, to),
                ...(hasBadge
                    ? [Decoration.widget({ widget: new BadgeWidget(mark, this.onBadgePressed), side: 1 }).range(to)]
                    : []),
            ]);
        return Decoration.set(ranges, true);
    }

    /** After every drawing, for the editor makes the elements anew as the reader scrolls. Those it kept are left alone, with a selection in them. */
    private paintRemoved(): void {
        if (this.panes.older) {
            return;
        }
        const elements = this.removedElements();
        const removed = elements.map(element => ({ element, at: this.panes.newer.posAtDOM(element) }));
        if (this.painted && isSameDrawing(this.painted, removed)) {
            return;
        }
        this.painted = removed;
        elements.forEach(clearMarks);
        for (const mark of this.marks.filter(({ isOlder }) => isOlder)) {
            const endsBeside = this.besideRemoved(mark).at(-1)?.toA === mark.to;
            paintMark(() => this.readRemoved(), [mark], mark, this.onBadgePressed, endsBeside ? NO_BADGE : 0);
        }
        elements.forEach(element => frameMarks(element, this.focusedKey));

        if (this.awaitedKey !== undefined && this.scrollToRemoved(this.awaitedKey)) {
            this.awaitedKey = undefined;
        }
    }

    private scrollToRemoved(key: string): boolean {
        const mark = this.removedElements()
            .flatMap(element => findMarks(element, key))
            .at(0);
        mark?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return mark !== undefined;
    }

    private removedElements(): readonly HTMLElement[] {
        return this.panes.older ? [] : [...this.panes.newer.contentDOM.querySelectorAll<HTMLElement>(REMOVED_SELECTOR)];
    }

    /** The stretches of the old text drawn as whole lines over the new ones; the rest is drawn within the new lines. */
    private oldLines(): readonly TextRange[] {
        this.oldLinesRead ??= readOldLines(this.panes.newer);
        return this.oldLinesRead;
    }

    /** Where the letters of the old text stand in the widgets of the unified mode. */
    private readRemoved(): readonly TextChunk[] {
        const { newer } = this.panes;
        return this.removedElements().flatMap(element => {
            const at = newer.posAtDOM(element);
            if (!element.matches(OLD_LINES_SELECTOR)) {
                const change = this.changes.find(({ fromA, toA, fromB }) => fromB === at && fromA < toA);
                return change ? readLine(element, change.fromA) : [];
            }
            const chunk = getChunks(newer.state)?.chunks.find(({ fromB }) => fromB === at);
            if (!chunk) {
                return [];
            }
            let from = chunk.fromA;
            return [...element.querySelectorAll<HTMLElement>(OLD_LINE_SELECTOR)].flatMap(line => {
                const chunks = readLine(line, from);
                from += line.textContent.length + 1;
                return chunks;
            });
        });
    }

    /** The folded lines stand in both columns in the same order, and have to go from both. */
    private unfold(range: TextRange): void {
        const folded = readFolded(this.panes.newer);
        const indexes = [...folded.keys()].filter(
            index => folded[index].from < range.to && range.from < folded[index].to,
        );
        for (const view of indexes.length > 0 ? this.editors() : []) {
            const own = readFolded(view);
            view.dispatch({ effects: indexes.map(index => uncollapseUnchanged.of(own[index].from)) });
        }
    }
}

class BadgeWidget extends WidgetType {
    constructor(
        private readonly look: MarkLook,
        private readonly onPressed: (key: string) => void,
    ) {
        super();
    }

    override eq({ look, onPressed }: BadgeWidget): boolean {
        return (
            look.key === this.look.key &&
            look.label === this.look.label &&
            look.isDraft === this.look.isDraft &&
            onPressed === this.onPressed
        );
    }

    override toDOM(view: EditorView): HTMLElement {
        return createBadge(view.dom.ownerDocument, this.look, this.onPressed);
    }
}

function isSameDrawing(before: readonly RemovedElement[], now: readonly RemovedElement[]): boolean {
    return (
        before.length === now.length &&
        before.every(({ element, at }, index) => element === now[index].element && at === now[index].at)
    );
}

function scrollTo(view: EditorView, position: number): void {
    view.dispatch({
        effects: EditorView.scrollIntoView(Math.min(position, view.state.doc.length), { y: 'center' }),
    });
}

function readChanges(view: EditorView): readonly TextChange[] {
    return (getChunks(view.state)?.chunks ?? []).flatMap(({ fromA, fromB, changes }) =>
        changes.map(change => ({
            fromA: fromA + change.fromA,
            toA: fromA + change.toA,
            fromB: fromB + change.fromB,
            toB: fromB + change.toB,
        })),
    );
}

interface BlockWidget extends TextRange {
    readonly widget: WidgetType;
}

/** What the editor draws between its lines or in place of them: it tells of that by its decorations alone. */
function readBlocks(view: EditorView): readonly BlockWidget[] {
    const blocks: BlockWidget[] = [];
    for (const source of view.state.facet(EditorView.decorations)) {
        if (typeof source !== 'function') {
            source.between(0, view.state.doc.length, (from, to, { spec }) => {
                const { block, widget } = spec as { readonly block?: boolean; readonly widget?: WidgetType };
                if (block && widget) {
                    blocks.push({ from, to, widget });
                }
            });
        }
    }
    return blocks;
}

/** The lines the editor shows as a note of their number. */
function readFolded(view: EditorView): readonly TextRange[] {
    return readBlocks(view).filter(({ from, to }) => from < to);
}

/** Every change has a block for its old lines, left empty when the removed words are drawn within the new ones. */
function readOldLines(view: EditorView): readonly TextRange[] {
    const chunks = getChunks(view.state)?.chunks ?? [];
    return readBlocks(view)
        .filter(({ from, to, widget }) => from === to && widget.toDOM(view).querySelector(OLD_LINE_SELECTOR))
        .flatMap(({ from }) => chunks.filter(({ fromB }) => fromB === from))
        .map(({ fromA, toA }) => ({ from: fromA, to: toA }));
}

function rangeInEditor(view: EditorView, range: Range): TextRange {
    return {
        from: view.posAtDOM(range.startContainer, range.startOffset),
        to: view.posAtDOM(range.endContainer, range.endOffset),
    };
}

function readLine(element: HTMLElement, start: number): readonly TextChunk[] {
    const chunks: TextChunk[] = [];
    const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let from = start;
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        chunks.push({ node, offset: 0, from, length: node.length });
        from += node.length;
    }
    return chunks;
}
