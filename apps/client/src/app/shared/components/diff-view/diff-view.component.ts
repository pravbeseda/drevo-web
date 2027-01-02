import { AlignedRun, alignDiff, TextChange } from '../../helpers/align-diff';
import { SidebarActionComponent } from '../sidebar-action/sidebar-action.component';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    ElementRef,
    inject,
    input,
    OnInit,
    signal,
    viewChild,
} from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { escapeHtml } from '@drevo-web/shared';
import { DIFF_ENGINES, DiffChange, DiffEngineEntry } from '@drevo-web/shared/diff';

/** A piece of the diff as it is drawn. */
export interface DrawnPiece extends DiffChange {
    /** Where it begins in its text: a removed piece in the old one, the others in the new. Absent when that is not known. */
    readonly from?: number;
}

/** Unchanged lines drawn as a note of their number. */
export interface FoldedLines {
    readonly foldedLines: number;
    /** Where the lines stand in the new text. Absent when that is not known. */
    readonly from?: number;
    readonly to?: number;
}

export type DrawnItem = DrawnPiece | FoldedLines;

interface DiffSegment {
    readonly collapsed: boolean;
    readonly lines: readonly DrawnPiece[][];
}

const LINE_BREAK: DrawnPiece = { type: 'equal', text: '\n' };

@Component({
    selector: 'app-diff-view',
    imports: [SidebarActionComponent],
    templateUrl: './diff-view.component.html',
    styleUrl: './diff-view.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.auto-height]': 'autoHeight()',
    },
})
export class DiffViewComponent implements OnInit {
    readonly oldText = input.required<string>();
    readonly newText = input.required<string>();
    /**
     * Grow to content height instead of filling a fixed box and scrolling
     * internally — for use inside an outer scroll container (e.g. the diff page,
     * where the review block and the diff share one scrollbar).
     */
    readonly autoHeight = input(false);

    private readonly logger = inject(LoggerService).withContext('DiffViewComponent');

    private readonly _selectedEngine = signal<DiffEngineEntry>(DIFF_ENGINES[0]);
    private readonly _collapsed = signal(true);

    readonly selectedEngine = this._selectedEngine.asReadonly();
    readonly engines = DIFF_ENGINES;
    readonly collapsed = this._collapsed.asReadonly();

    private readonly _hasTexts = signal(false);
    /** False while the view is made and has not been given its texts: nothing of it can be read before that. */
    readonly hasTexts = this._hasTexts.asReadonly();

    private readonly contentRef = viewChild<ElementRef<HTMLElement>>('content');
    /** The element the diff is drawn in. */
    readonly content = computed(() => this.contentRef()?.nativeElement);

    private readonly engineChanges = computed(() =>
        this._selectedEngine().engine.computeDiff(this.oldText(), this.newText()),
    );
    private readonly aligned = computed(() => alignDiff(this.oldText(), this.newText(), this.engineChanges()));

    /** Whether it is known where the drawn pieces stand in the texts. */
    readonly isPlaced = computed(() => this.aligned() !== undefined);
    readonly changes = computed<readonly TextChange[]>(() => this.aligned()?.changes ?? []);
    /** What is drawn, in the order of the text. */
    readonly items = computed<readonly DrawnItem[]>(() =>
        this._collapsed() ? this.foldUnchanged(this.pieces()) : this.pieces(),
    );
    readonly diffHtml = computed(() => joinPieces(this.items()).map(renderItem).join(''));

    /** As the engine gives them, cut where it is not known where a stretch stands. */
    private readonly pieces = computed<readonly DrawnPiece[]>(() => {
        const runs = this.aligned()?.runs;
        return this.engineChanges().flatMap((change, index) => (runs ? cutByRuns(change, runs[index]) : [change]));
    });

    ngOnInit(): void {
        this._hasTexts.set(true);
    }

    toggleEngine(): void {
        const currentIndex = this.engines.indexOf(this._selectedEngine());
        const nextIndex = (currentIndex + 1) % this.engines.length;
        this._selectedEngine.set(this.engines[nextIndex]);
        this.logger.info('Diff engine changed', { engineId: this._selectedEngine().id });
    }

    toggleCollapsed(): void {
        this._collapsed.update(v => !v);
        this.logger.info('Collapsed mode changed', { collapsed: this._collapsed() });
    }

    unfold(): void {
        this._collapsed.set(false);
    }

    private foldUnchanged(pieces: readonly DrawnPiece[]): readonly DrawnItem[] {
        const items: DrawnItem[] = [];
        let needsNewline = false;

        for (const segment of this.groupLinesIntoSegments(this.splitIntoLines(pieces))) {
            if (segment.collapsed) {
                items.push({ foldedLines: segment.lines.length, ...spanOf(segment.lines.flat()) });
                needsNewline = false;
                continue;
            }
            for (const line of segment.lines) {
                if (needsNewline) items.push(LINE_BREAK);
                items.push(...line);
                needsNewline = true;
            }
        }

        return items;
    }

    /**
     * Split lines into runs: every changed line is its own rendered segment, and
     * a run of unchanged lines collapses into a placeholder unless it is a single line.
     */
    private groupLinesIntoSegments(lines: DrawnPiece[][]): DiffSegment[] {
        const isChanged = lines.map(line => line.some(c => c.type !== 'equal'));
        const segments: DiffSegment[] = [];
        let i = 0;

        while (i < lines.length) {
            if (isChanged[i]) {
                segments.push({ collapsed: false, lines: [lines[i]] });
                i++;
                continue;
            }
            let end = i;
            while (end < lines.length && !isChanged[end]) end++;
            const run = lines.slice(i, end);
            segments.push({ collapsed: run.length > 1, lines: run });
            i = end;
        }

        return segments;
    }

    private splitIntoLines(pieces: readonly DrawnPiece[]): DrawnPiece[][] {
        const lines: DrawnPiece[][] = [[]];
        for (const { type, text: pieceText, from: pieceFrom } of pieces) {
            let offset = 0;
            for (const [index, part] of pieceText.split('\n').entries()) {
                if (index > 0) lines.push([]);
                const text = part.replace(/\r/g, '');
                if (text) {
                    lines[lines.length - 1].push({
                        type,
                        text,
                        from: pieceFrom === undefined ? undefined : pieceFrom + offset,
                    });
                }
                offset += part.length + 1;
            }
        }
        while (lines.length > 0 && lines[lines.length - 1].length === 0) {
            lines.pop();
        }

        return lines.map(line => {
            if (line.some(piece => piece.text.trim())) return line;
            return line.map(({ text }) => ({ type: 'equal' as const, text }));
        });
    }
}

function cutByRuns({ type, text }: DiffChange, runs: readonly AlignedRun[]): readonly DrawnPiece[] {
    const pieces: DrawnPiece[] = [];
    let drawn = 0;
    for (const { at, length, from } of runs) {
        pieces.push({ type, text: text.slice(drawn, at) }, { type, text: text.slice(at, at + length), from });
        drawn = at + length;
    }
    pieces.push({ type, text: text.slice(drawn) });
    return pieces.filter(piece => piece.text);
}

function spanOf(pieces: readonly DrawnPiece[]): Pick<FoldedLines, 'from' | 'to'> {
    const placed = pieces.flatMap(({ from, text }) => (from === undefined ? [] : [{ from, to: from + text.length }]));
    return { from: placed.at(0)?.from, to: placed.at(-1)?.to };
}

/** One element for what the reader sees as one piece. */
function joinPieces(items: readonly DrawnItem[]): readonly DrawnItem[] {
    const joined: DrawnItem[] = [];
    for (const item of items) {
        const last = joined.at(-1);
        if (last && !('foldedLines' in last) && !('foldedLines' in item) && last.type === item.type) {
            joined[joined.length - 1] = { type: last.type, text: last.text + item.text };
        } else {
            joined.push(item);
        }
    }
    return joined;
}

function renderItem(item: DrawnItem): string {
    if ('foldedLines' in item) {
        return `<div class="diff-collapsed-lines">Строк без изменений: ${item.foldedLines}</div>`;
    }
    const escaped = escapeHtml(item.text);
    return item.type === 'equal' ? escaped : `<span class="diff-${item.type}">${escaped}</span>`;
}
