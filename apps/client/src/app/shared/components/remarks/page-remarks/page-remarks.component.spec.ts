import { RemarksComponent } from '../remarks.component';
import { PageRemarksComponent } from './page-remarks.component';
import { ApprovalStatus } from '@drevo-web/shared';
import { createComponentFactory } from '@ngneat/spectator/jest';
import { MockComponent } from 'ng-mocks';

const MARKUP = 'Он *сгорел* весной.';

describe('PageRemarksComponent', () => {
    const createComponent = createComponentFactory({
        component: PageRemarksComponent,
        overrideComponents: [
            [
                PageRemarksComponent,
                { remove: { imports: [RemarksComponent] }, add: { imports: [MockComponent(RemarksComponent)] } },
            ],
        ],
    });

    it('should give the list the text of the version, its places those of the markup', () => {
        const text = document.createElement('div');
        text.innerHTML = '<p>Он <b>сгорел</b> весной.</p>';

        const spectator = createComponent({
            props: { kind: 'news', versionId: 700, approved: ApprovalStatus.Pending, markup: MARKUP, text },
        });

        const list = spectator.query(RemarksComponent)!;
        expect([list.kind(), list.versionId(), list.approved()]).toEqual(['news', 700, ApprovalStatus.Pending]);
        const surface = list.surface();
        const from = MARKUP.indexOf('сгорел');
        const mark = {
            key: 'remark-1',
            label: '1',
            title: 'Замечание 1',
            isDraft: false,
            from,
            to: from + 6,
            order: from,
        };
        expect(surface.paint([mark], jest.fn())).toEqual(new Set(['remark-1']));
        expect(text.querySelector('[data-testid="remark-mark"]')?.textContent).toBe('сгорел');
        expect(surface.find({ text: 'сгорел', place: { versionId: 700, from, to: from + 6 } })).toBeTruthy();
    });
});
