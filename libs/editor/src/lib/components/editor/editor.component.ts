import { linksUpdatedEffect } from '../../constants/editor-effects';
import { insertTagInView } from '../../helpers/insert-tag';
import { EditorFactoryService } from '../../services/editor-factory/editor-factory.service';
import { WikiHighlighterService } from '../../services/wiki-highlighter/wiki-highlighter.service';
import { ValidationResult } from '../../validation/models/validation-result.model';
import { CustomToolbarAction, TOOLBAR_GROUPS, ToolbarAction } from './editor-toolbar.config';
import {
    AfterViewInit,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    effect,
    ElementRef,
    EventEmitter,
    inject,
    input,
    Input,
    OnInit,
    Output,
    ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { openLintPanel, closeLintPanel } from '@codemirror/lint';
import { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { WINDOW } from '@drevo-web/core';
import { formatKeyBinding, InsertTagCommand, isMacPlatform } from '@drevo-web/shared';
import { IconComponent } from '@drevo-web/ui/icon';
import { BehaviorSubject, debounceTime, filter } from 'rxjs';

const LINKS_CHECK_DEBOUNCE_MS = 300;

interface ToolbarActionView {
    readonly id: string;
    readonly icon: string;
    readonly fontSet?: string;
    readonly tooltipWithKey: string;
    readonly command: InsertTagCommand;
}

interface ToolbarGroupView {
    readonly actions: readonly ToolbarActionView[];
}

function buildTooltip(action: ToolbarAction, isMac: boolean): string {
    if (!action.keyBinding) {
        return action.tooltip;
    }
    return `${action.tooltip} (${formatKeyBinding(action.keyBinding, isMac)})`;
}

function buildToolbarGroups(isMac: boolean): readonly ToolbarGroupView[] {
    return TOOLBAR_GROUPS.map(group => ({
        actions: group.actions.map(action => ({
            id: action.id,
            icon: action.icon,
            fontSet: action.fontSet,
            tooltipWithKey: buildTooltip(action, isMac),
            command: action.command,
        })),
    }));
}

@Component({
    selector: 'lib-editor',
    imports: [IconComponent],
    providers: [EditorFactoryService, WikiHighlighterService],
    templateUrl: './editor.component.html',
    styleUrls: ['./editor.component.scss', 'codemirror-custom.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '[class.editor--auto-height]': 'autoHeight()',
        '[class.editor--frameless]': 'frameless()',
    },
})
export class EditorComponent implements OnInit, AfterViewInit {
    private linksSubject = new BehaviorSubject<Record<string, boolean>>({});

    @ViewChild('editorContainer')
    editorContainer?: ElementRef<HTMLElement>;

    readonly content = input.required<string>();
    readonly customExtensions = input<Extension[]>([]);
    readonly showToolbar = input(true);
    /** Grow with the text, within bounds, instead of filling the container — for a form field rather than a page. */
    readonly autoHeight = input(false);
    /** No side borders, fill, lint gutter or focus outline — for a field set into a form that draws its own edges. */
    readonly frameless = input(false);
    readonly customActions = input<CustomToolbarAction[]>([]);

    @Input()
    set insertTagCommand(command: InsertTagCommand | null) {
        if (!command) {
            return;
        }
        this.insertTag(command);
    }

    @Output()
    readonly updateLinksEvent = new EventEmitter<string[]>();

    @Output()
    readonly contentChanged = new EventEmitter<string>();

    @Output()
    readonly validationChange = new EventEmitter<ValidationResult>();

    @Input()
    set linksStatus(links: Record<string, boolean>) {
        this.linksSubject.next(links);

        const changed = this.wikiHighlighterService.updateLinksState(links);
        if (changed && this.editor) {
            this.editor.dispatch({
                effects: linksUpdatedEffect.of(undefined),
            });
        }
    }
    get linksStatus(): Record<string, boolean> {
        return this.linksSubject.getValue();
    }

    readonly toolbarGroups: readonly ToolbarGroupView[];

    private editor?: EditorView;

    private readonly destroyRef = inject(DestroyRef);
    private readonly editorFactory = inject(EditorFactoryService);
    private readonly wikiHighlighterService = inject(WikiHighlighterService);
    private readonly windowRef = inject(WINDOW, { optional: true });

    constructor() {
        this.toolbarGroups = buildToolbarGroups(isMacPlatform(this.windowRef ?? undefined));

        effect(() => {
            const newContent = this.content();
            if (!this.editor) return;

            const currentContent = this.editor.state.doc.toString();
            if (currentContent !== newContent) {
                this.editor.dispatch({
                    changes: { from: 0, to: currentContent.length, insert: newContent },
                });
            }
        });
    }

    ngOnInit() {
        this.wikiHighlighterService.updateLinks$
            .pipe(
                takeUntilDestroyed(this.destroyRef),
                filter(links => links.length > 0),
                debounceTime(LINKS_CHECK_DEBOUNCE_MS),
            )
            .subscribe(links => {
                this.updateLinksEvent.emit(links);
            });
    }

    ngAfterViewInit(): void {
        if (this.editorFactory.isServer() || !this.editorContainer) return;

        this.editor = new EditorView({
            state: this.editorFactory.createState(this.content(), this.customExtensions()),
            parent: this.editorContainer.nativeElement,
        });

        this.editorFactory.setChangeHandler(text => this.contentChanged.emit(text));
        this.editorFactory.setValidationHandler(result => this.validationChange.emit(result));

        this.editor.contentDOM.setAttribute('spellcheck', 'true');
        this.editor.contentDOM.setAttribute('autocorrect', 'on');
    }

    insertText(command: InsertTagCommand): void {
        this.insertTag(command);
    }

    requestMeasure(): void {
        this.editor?.requestMeasure();
    }

    focus(): void {
        this.editor?.focus();
    }

    /** Text put in through `content` leaves the cursor before it. */
    moveCursorToEnd(): void {
        this.editor?.dispatch({ selection: { anchor: this.editor.state.doc.length }, scrollIntoView: true });
    }

    toggleLintPanel(): boolean {
        if (!this.editor) return false;

        const panelOpen = !!this.editor.dom.querySelector('.cm-panel-lint');
        if (panelOpen) {
            closeLintPanel(this.editor);
        } else {
            openLintPanel(this.editor);
        }
        return !panelOpen;
    }

    onToolbarAction(action: ToolbarActionView): void {
        this.insertTag(action.command);
    }

    private insertTag(command: InsertTagCommand): void {
        if (!this.editor) {
            return;
        }
        insertTagInView(this.editor, command);
    }
}
