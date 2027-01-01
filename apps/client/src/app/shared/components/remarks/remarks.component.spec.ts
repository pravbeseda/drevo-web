import { RemarkDraft, RemarkDraftService } from '../../../services/remarks/remark-draft.service';
import { RemarkService } from '../../../services/remarks/remark.service';
import { AuthService } from '../../../services/auth/auth.service';
import { RemarksComponent } from './remarks.component';
import { createRemark, createRemarkList } from './remarks.testing';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { ApprovalStatus, RemarkList } from '@drevo-web/shared';
import { ModalService } from '@drevo-web/ui/modal';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { NEVER, Observable, of, throwError } from 'rxjs';

const COUNT = '[data-testid="remarks-count"]';
const ADD = '[data-testid="remarks-add"]';
const HINT = '[data-testid="remarks-hint"]';
const ERROR = '[data-testid="remarks-error"]';
const RETRY = '[data-testid="remarks-retry"]';
const CARD = '[data-testid="remark-card"]';
const DRAFTS = '[data-testid="remark-drafts"]';
const DRAFT = '[data-testid="remark-draft"]';
const DRAFT_TEXT = '[data-testid="remark-draft-text"] textarea';
const PUBLISH_ALL = '[data-testid="remark-drafts-publish"]';
const REMOVE_ALL = '[data-testid="remark-drafts-remove"]';

describe('RemarksComponent', () => {
    let spectator: Spectator<RemarksComponent>;
    let remarkService: jest.Mocked<RemarkService>;
    let draftService: jest.Mocked<RemarkDraftService>;

    const createComponent = createComponentFactory({
        component: RemarksComponent,
        providers: [mockLoggerProvider()],
        mocks: [RemarkService, RemarkDraftService, ModalService, AuthService],
        detectChanges: false,
    });

    const create = async (
        list$: Observable<RemarkList> = of(createRemarkList()),
        drafts: readonly RemarkDraft[] = [],
    ): Promise<void> => {
        spectator = createComponent({ props: { kind: 'news', versionId: 700, approved: ApprovalStatus.Pending } });
        remarkService = spectator.inject(RemarkService);
        draftService = spectator.inject(RemarkDraftService);
        remarkService.getList.mockReturnValue(list$);
        draftService.load.mockReturnValue(of(drafts));
        spectator.detectChanges();
        await spectator.fixture.whenStable();
    };

    const draft = (id: number, text = `Замечание ${id}`): RemarkDraft => ({ id, versionId: 700, text });

    it('should read the remarks of the version', async () => {
        await create(of(createRemarkList({ remarks: [createRemark({ id: 1 }), createRemark({ id: 2, number: 4 })] })));

        expect(remarkService.getList).toHaveBeenCalledWith('news', 700);
        expect(spectator.query(COUNT)).toHaveExactTrimmedText('Замечаний: 2');
        expect(spectator.queryAll(CARD)).toHaveLength(2);
    });

    it('should say that there are none yet', async () => {
        await create();

        expect(spectator.query(COUNT)).toHaveExactTrimmedText('Замечаний пока нет');
        expect(spectator.query(DRAFTS)).toBeNull();
    });

    it('should wait for the list without a word', async () => {
        await create(NEVER);

        expect(spectator.query('ui-spinner')).toBeTruthy();
        expect(spectator.query(COUNT)).toBeNull();
        expect(spectator.query(ADD)).toBeNull();
    });

    it('should say that the list did not load and try again', async () => {
        await create(throwError(() => new Error('offline')));
        expect(spectator.query(ERROR)).toHaveExactTrimmedText('Не удалось загрузить замечания');
        expect(spectator.query(ADD)).toBeNull();

        remarkService.getList.mockReturnValue(of(createRemarkList()));
        spectator.click(RETRY);

        expect(spectator.query(ERROR)).toBeNull();
        expect(spectator.query(COUNT)).toBeTruthy();
    });

    it('should offer writing only where the API allows it', async () => {
        await create(of(createRemarkList({ canAdd: false, remarks: [createRemark()] })));

        expect(spectator.queryAll(CARD)).toHaveLength(1);
        expect(spectator.query(ADD)).toBeNull();
        expect(spectator.query(HINT)).toBeNull();
    });

    it('should ask again what may be done once the version is decided on the same page', async () => {
        await create();
        remarkService.getList.mockReturnValue(of(createRemarkList({ canAdd: false })));

        spectator.setInput('approved', ApprovalStatus.Approved);

        expect(remarkService.getList).toHaveBeenCalledTimes(2);
        expect(spectator.query(ADD)).toBeNull();
    });

    it('should add one more form, put the cursor into it and leave the others alone', async () => {
        await create(undefined, [draft(1)]);
        expect(spectator.query(HINT)).toHaveExactTrimmedText('Можно написать и ко всей правке');

        spectator.click(ADD);
        await spectator.fixture.whenStable();

        const fields = spectator.queryAll<HTMLTextAreaElement>(DRAFT_TEXT);
        expect(fields.map(field => field.value)).toEqual(['Замечание 1', '']);
        expect(fields[1]).toBeFocused();
    });

    it('should count the drafts and say who sees them', async () => {
        await create(undefined, [draft(1), draft(2), draft(3, '')]);

        expect(spectator.query(DRAFTS)).toContainText('Черновики: 3. Их видите только вы');
        expect(spectator.query(PUBLISH_ALL)).toHaveExactTrimmedText('Опубликовать все: 2');
    });

    it('should publish all drafts at once', async () => {
        await create(undefined, [draft(1), draft(2)]);
        const list = createRemarkList({ remarks: [createRemark()] });
        remarkService.add.mockReturnValue(of({ status: 'saved', list }));

        spectator.click(PUBLISH_ALL);

        expect(remarkService.add).toHaveBeenCalledTimes(2);
        expect(spectator.query(DRAFTS)).toBeNull();
        expect(spectator.queryAll(CARD)).toHaveLength(1);
    });

    it('should hold the buttons of all drafts while one is on its way', async () => {
        await create(undefined, [draft(1), draft(2)]);
        remarkService.add.mockReturnValue(NEVER);

        spectator.click('[data-testid="remark-draft-publish"]');

        expect(spectator.query(PUBLISH_ALL)).toBeDisabled();
        expect(spectator.query(REMOVE_ALL)).toBeDisabled();
    });

    it('should leave a single draft to its own button', async () => {
        await create(undefined, [draft(1)]);

        expect(spectator.query(PUBLISH_ALL)).toBeNull();
        expect(spectator.query(REMOVE_ALL)).toBeTruthy();
    });

    it('should remove all drafts', async () => {
        await create(undefined, [draft(1), draft(2)]);

        spectator.click(REMOVE_ALL);

        expect(spectator.query(DRAFTS)).toBeNull();
        expect(draftService.remove).toHaveBeenCalledTimes(2);
    });

    it('should keep the drafts of an edit that takes no remarks any more', async () => {
        await create(of(createRemarkList({ canAdd: false })), [draft(1), draft(2)]);

        expect(spectator.queryAll(DRAFT)).toHaveLength(2);
        expect(spectator.query(PUBLISH_ALL)).toBeNull();
        expect(spectator.query('[data-testid="remark-draft-publish"]')).toBeNull();
    });

    it('should pass a draft and a remark on to the store', async () => {
        await create(of(createRemarkList({ remarks: [createRemark({ id: 17, allowed: ['delete'] })] })), [draft(1)]);
        remarkService.add.mockReturnValue(NEVER);
        remarkService.delete.mockReturnValue(NEVER);

        spectator.typeInElement('Исправлено', DRAFT_TEXT);
        expect(draftService.save).toHaveBeenCalledWith(
            'news',
            createRemarkList().edit,
            expect.objectContaining({ id: 1, text: 'Исправлено' }),
        );

        spectator.click('[data-testid="remark-draft-publish"]');
        expect(remarkService.add).toHaveBeenCalledWith('news', 700, { text: 'Исправлено', quote: undefined });
        expect(spectator.query('[data-testid="remark-draft-publish"]')).toBeDisabled();
    });

    it('should delete a remark after the question on its card', async () => {
        await create(of(createRemarkList({ remarks: [createRemark({ id: 17, allowed: ['delete'] })] })));
        remarkService.delete.mockReturnValue(of({ status: 'saved', list: createRemarkList() }));

        spectator.click('[data-testid="remark-delete"]');
        spectator.click('[data-testid="remark-delete-confirm"]');

        expect(remarkService.delete).toHaveBeenCalledWith(17);
        expect(spectator.queryAll(CARD)).toHaveLength(0);
        expect(spectator.query(COUNT)).toHaveExactTrimmedText('Замечаний пока нет');
    });

    it('should remove one draft', async () => {
        await create(undefined, [draft(1), draft(2)]);

        spectator.click('[data-testid="remark-draft-remove"]');

        expect(spectator.queryAll(DRAFT)).toHaveLength(1);
    });
});
