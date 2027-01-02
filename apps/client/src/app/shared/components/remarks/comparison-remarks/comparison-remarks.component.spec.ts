import { CmPanes } from '../../cm-diff-editor/cm-diff-editor.component';
import { DiffViewComponent } from '../../diff-view/diff-view.component';
import { CmSurface } from '../remark-text/cm-surface';
import { DiffSurface } from '../remark-text/diff-surface';
import { RemarksComponent } from '../remarks.component';
import { ComparisonRemarksComponent, ComparisonView } from './comparison-remarks.component';
import { EditorView } from '@codemirror/view';
import { ApprovalStatus } from '@drevo-web/shared';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { MockComponent } from 'ng-mocks';

const TEXTS = { older: { versionId: 690, text: 'старый' }, newer: { versionId: 700, text: 'новый' } };

describe('ComparisonRemarksComponent', () => {
    let spectator: Spectator<ComparisonRemarksComponent>;
    const createComponent = createComponentFactory({
        component: ComparisonRemarksComponent,
        overrideComponents: [
            [
                ComparisonRemarksComponent,
                {
                    remove: { imports: [RemarksComponent] },
                    add: { imports: [MockComponent(RemarksComponent)] },
                },
            ],
        ],
    });
    const create = (view: ComparisonView | undefined): void => {
        spectator = createComponent({
            props: { kind: 'news', approved: ApprovalStatus.Pending, texts: TEXTS, view },
        });
    };
    const list = (): RemarksComponent | null => spectator.query(RemarksComponent);
    const editor = (): EditorView => new EditorView({ doc: 'новый' });
    const htmlView = {} as DiffViewComponent;

    it('should list the remarks of the newer version', () => {
        create({ newer: editor() });

        expect([list()?.kind(), list()?.versionId(), list()?.approved()]).toEqual([
            'news',
            700,
            ApprovalStatus.Pending,
        ]);
    });

    it('should mark them in whatever the texts are drawn by', () => {
        create({ newer: editor() });
        expect(list()?.surface()).toBeInstanceOf(CmSurface);

        spectator.setInput('view', htmlView);
        expect(list()?.surface()).toBeInstanceOf(DiffSurface);
    });

    it('should tell the list when two texts stand side by side', () => {
        const panes: CmPanes = { newer: editor(), older: editor() };
        create(panes);
        expect(list()?.isByTwoTexts()).toBe(true);

        spectator.setInput('view', htmlView);
        expect(list()?.isByTwoTexts()).toBe(false);
    });

    it('should wait for the texts to be drawn', () => {
        create(undefined);

        expect(list()).toBeNull();
    });

    it('should keep the list and its drafts while one view gives way to another', () => {
        create({ newer: editor() });
        const before = list();

        spectator.setInput('view', undefined);
        spectator.setInput('view', htmlView);

        expect(list()).toBe(before);
    });
});
