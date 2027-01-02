import { RemarkDraft, RemarkDraftService } from '../../../services/remarks/remark-draft.service';
import { RemarkService } from '../../../services/remarks/remark.service';
import { AuthService } from '../../../services/auth/auth.service';
import { RemarksComponent } from './remarks.component';
import { createRemark, createRemarkList } from './remarks.testing';
import { mockLoggerProvider } from '@drevo-web/core/testing';
import { expectAny } from '@drevo-web/shared/testing';
import { ApprovalStatus, RemarkList, RemarkQuote } from '@drevo-web/shared';
import { provideRouter } from '@angular/router';
import { PageSurface } from './remark-text/page-surface';
import { RemarkTextComponent } from './remark-text/remark-text.component';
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

const MARKUP = 'Он сгорел весной 1842 года.\n\nКаменный храм.';
const HTML = '<p>Он сгорел весной 1842 года.</p><p>Каменный храм.</p>';

/** A quote of words of the text on the screen. */
const quoteOf = (words: string, versionId = 700): RemarkQuote => {
    const from = MARKUP.indexOf(words);
    return { text: words, place: { versionId, from, to: from + words.length } };
};

describe('RemarksComponent', () => {
    let text: HTMLElement;
    let spectator: Spectator<RemarksComponent>;
    let remarkService: jest.Mocked<RemarkService>;
    let draftService: jest.Mocked<RemarkDraftService>;

    const createComponent = createComponentFactory({
        component: RemarksComponent,
        providers: [mockLoggerProvider(), provideRouter([])],
        mocks: [RemarkService, RemarkDraftService, ModalService, AuthService],
        detectChanges: false,
    });

    const create = async (
        list$: Observable<RemarkList> = of(createRemarkList()),
        drafts: readonly RemarkDraft[] = [],
    ): Promise<void> => {
        spectator = createComponent({
            props: {
                kind: 'news',
                versionId: 700,
                approved: ApprovalStatus.Pending,
                surface: new PageSurface(text, MARKUP, 700),
            },
        });
        remarkService = spectator.inject(RemarkService);
        draftService = spectator.inject(RemarkDraftService);
        remarkService.getList.mockReturnValue(list$);
        draftService.load.mockReturnValue(of(drafts));
        spectator.detectChanges();
        await spectator.fixture.whenStable();
    };

    beforeEach(() => {
        Element.prototype.scrollIntoView = jest.fn();
        text = document.createElement('div');
        text.innerHTML = HTML;
        document.body.append(text);
    });

    afterEach(() => text.remove());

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
        expect(spectator.query(HINT)).toHaveExactTrimmedText(
            'Выделите слова в тексте. Можно написать и ко всей правке',
        );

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

    describe('and the words of the text', () => {
        const BAR_WORDS = '[data-testid="remark-bar-words"]';
        const BAR_SHOWN = '[data-testid="remark-bar-shown"]';
        const placed = createRemark({ id: 17, number: 3, text: 'Нужен источник', quote: quoteOf('сгорел весной') });

        const marked = (key: string): string =>
            [...text.querySelectorAll(`[data-testid="remark-mark"][data-key="${key}"]`)]
                .map(mark => mark.textContent)
                .join('');
        const choose = (quote: RemarkQuote | undefined): void => {
            spectator.query(RemarkTextComponent)?.chosen.emit(quote);
            spectator.detectChanges();
        };

        it('should mark the words of a remark and of a draft, each in its own way', async () => {
            await create(of(createRemarkList({ remarks: [placed] })), [{ ...draft(1), quote: quoteOf('Каменный') }]);

            expect(marked('remark-17')).toBe('сгорел весной');
            expect(text.querySelector('[data-label="3"]')).toHaveAttribute('aria-label', 'Замечание 3');
            expect(marked('draft-1')).toBe('Каменный');
            expect(text.querySelector('[data-label="черновик"]')).toBeTruthy();
        });

        it('should go to the words from a card, and keep at hand what the remark says', async () => {
            await create(of(createRemarkList({ remarks: [placed] })));

            spectator.click('[data-testid="remark-quote"]');

            const mark = text.querySelector('[data-testid="remark-mark"]');
            expect(mark?.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
            expect(mark).toHaveClass('remark-mark--focused');
            expect(spectator.query(CARD)).toHaveClass('focused');
            expect(spectator.query(BAR_SHOWN)).toHaveExactTrimmedText('№ 3: Нужен источник');
        });

        it('should go to the card from a badge, and from the line at the bottom', async () => {
            await create(of(createRemarkList({ remarks: [placed] })));

            text.querySelector<HTMLElement>('[data-testid="remark-badge"]')?.click();
            spectator.detectChanges();
            expect(spectator.query(CARD)).toBeFocused();
            expect(spectator.query(CARD)).toHaveClass('focused');

            spectator.click('[data-testid="remark-quote"]');
            spectator.click('[data-testid="remark-bar-to-card"]');
            expect(spectator.query(CARD)).toBeFocused();
            expect(spectator.query(BAR_SHOWN)).toBeNull();
        });

        it('should go to the form of a draft from its badge', async () => {
            await create(undefined, [{ ...draft(1), quote: quoteOf('Каменный') }]);

            text.querySelector<HTMLElement>('[data-testid="remark-badge"]')?.click();

            expect(spectator.query(DRAFT_TEXT)).toBeFocused();
        });

        it('should begin a draft with the chosen words and leave the others open', async () => {
            await create(undefined, [draft(1)]);
            const quote = quoteOf('сгорел весной');

            choose(quote);
            expect(spectator.query(BAR_WORDS)).toHaveExactTrimmedText('Выделено: «сгорел весной»');
            spectator.click('[data-testid="remark-bar-write"]');
            await spectator.fixture.whenStable();

            expect(spectator.queryAll(DRAFT)).toHaveLength(2);
            expect(draftService.save).toHaveBeenCalledWith('news', createRemarkList().edit, {
                id: expectAny(Number),
                versionId: 700,
                text: '',
                quote,
            });
            expect(spectator.query(BAR_WORDS)).toBeNull();
            expect(spectator.queryAll(DRAFT_TEXT)[1]).toBeFocused();
        });

        it('should let the words go by «Отмена», and when the reader lets them go', async () => {
            await create();
            choose(quoteOf('сгорел весной'));
            spectator.click('[data-testid="remark-bar-cancel"]');
            expect(spectator.query(BAR_WORDS)).toBeNull();

            choose(quoteOf('сгорел весной'));
            choose(undefined);
            expect(spectator.query(BAR_WORDS)).toBeNull();
        });

        it('should keep the words that a press on the bar itself lets go, as a finger does', async () => {
            await create();
            choose(quoteOf('сгорел весной'));

            spectator.dispatchMouseEvent('app-remark-bar', 'pointerdown');
            choose(undefined);

            expect(spectator.query(BAR_WORDS)).toBeTruthy();
        });

        it('should take the offer to write back with the right to', async () => {
            await create();
            choose(quoteOf('сгорел весной'));
            remarkService.getList.mockReturnValue(of(createRemarkList({ canAdd: false })));

            spectator.setInput('approved', ApprovalStatus.Approved);

            expect(spectator.query(BAR_WORDS)).toBeNull();
        });

        it('should let nobody choose words who may not write', async () => {
            await create(of(createRemarkList({ canAdd: false })));

            expect(spectator.query(RemarkTextComponent)?.canChoose()).toBe(false);
        });

        it('should lead a remark written to another version there, without a mark', async () => {
            const elsewhere = createRemark({ id: 18, versionId: 690, quote: quoteOf('сгорел весной', 690) });
            await create(of(createRemarkList({ remarks: [elsewhere] })));

            expect(text.querySelector('[data-testid="remark-mark"]')).toBeNull();
            expect(spectator.query('[data-testid="remark-version-link"]')).toHaveAttribute(
                'href',
                '/news/5/version/690',
            );
        });

        it('should lead a remark on words the edit removed to the comparison that shows them', async () => {
            const removed = createRemark({ id: 18, versionId: 700, quote: quoteOf('сгорел весной', 690) });
            await create(of(createRemarkList({ remarks: [removed] })));

            const link = spectator.query('[data-testid="remark-version-link"]');
            expect(link).toHaveAttribute('href', '/history/news/diff/700/690');
            expect(link).toHaveExactTrimmedText('Открыть сравнение, где видны эти слова');
        });

        it('should not lead to another version for a remark on the whole edit', async () => {
            await create(of(createRemarkList({ remarks: [createRemark({ versionId: 690 })] })));

            expect(spectator.query('[data-testid="remark-version-link"]')).toBeNull();
        });

        it('should list the remarks in the order of the text', async () => {
            const remarks = [
                createRemark({ id: 1, number: 1, quote: quoteOf('Каменный') }),
                createRemark({ id: 2, number: 2, quote: quoteOf('сгорел') }),
                createRemark({ id: 3, number: 3 }),
            ];
            await create(of(createRemarkList({ remarks })));

            expect(spectator.queryAll(CARD).map(card => /№ \d/.exec(card.textContent)?.[0])).toEqual([
                '№ 3',
                '№ 2',
                '№ 1',
            ]);
        });

        it('should not paint the marks anew while a draft is typed', async () => {
            await create(undefined, [{ ...draft(1), quote: quoteOf('Каменный') }]);
            const mark = text.querySelector('[data-testid="remark-mark"]');

            spectator.typeInElement('Ещё', DRAFT_TEXT);

            expect(text.querySelector('[data-testid="remark-mark"]')).toBe(mark);
        });
    });
});
