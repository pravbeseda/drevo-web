import { OpenDraft } from '../remarks.store';
import { RemarkDraftComponent } from './remark-draft.component';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';

const TEXT = '[data-testid="remark-draft-text"] textarea';
const PUBLISH = '[data-testid="remark-draft-publish"]';
const NO_PLACE = '[data-testid="remark-draft-no-place"]';
const REMOVE = '[data-testid="remark-draft-remove"]';

describe('RemarkDraftComponent', () => {
    let spectator: Spectator<RemarkDraftComponent>;
    const textChanged = jest.fn();
    const published = jest.fn();
    const removed = jest.fn();

    const createComponent = createComponentFactory(RemarkDraftComponent);

    const create = (draft: Partial<OpenDraft> = {}, canPublish = true): void => {
        jest.clearAllMocks();
        spectator = createComponent({
            props: { draft: { id: 1, versionId: 700, text: 'Нужен источник', isSending: false, ...draft }, canPublish },
        });
        spectator.output('textChanged').subscribe(textChanged);
        spectator.output('published').subscribe(published);
        spectator.output('removed').subscribe(removed);
    };

    it('should show the words it is about and its text', () => {
        create({ quote: { text: 'сгорел весной' } });

        expect(spectator.element).toContainText('сгорел весной');
        expect(spectator.query(TEXT)).toHaveValue('Нужен источник');
    });

    it('should lead to its words where they stand in the text', () => {
        create({ quote: { text: 'сгорел весной', place: { versionId: 700, from: 1, to: 14 } } });
        const shown = jest.fn();
        spectator.output('shown').subscribe(shown);
        expect(spectator.query(NO_PLACE)).toBeNull();

        spectator.setInput('canShow', true);
        spectator.click('[data-testid="remark-quote"]');

        expect(shown).toHaveBeenCalledTimes(1);
    });

    it('should say beforehand that the words will have no place', () => {
        create({ quote: { text: 'Портрет' } });

        expect(spectator.query(NO_PLACE)).toHaveExactTrimmedText(
            'Отметить место не получится, но слова останутся в замечании',
        );
    });

    it('should hand over what is typed and pressed', () => {
        create();

        spectator.typeInElement('Нужен другой источник', TEXT);
        spectator.click(PUBLISH);
        spectator.click(REMOVE);

        expect(textChanged).toHaveBeenCalledWith('Нужен другой источник');
        expect(published).toHaveBeenCalledTimes(1);
        expect(removed).toHaveBeenCalledTimes(1);
    });

    it('should not publish an empty one', () => {
        create({ text: '  ' });

        expect(spectator.query(PUBLISH)).toBeDisabled();
        expect(spectator.query(REMOVE)).not.toBeDisabled();
    });

    it('should hold still while it is on its way', () => {
        create({ isSending: true });

        expect(spectator.query<HTMLTextAreaElement>(TEXT)?.readOnly).toBe(true);
        expect(spectator.query(PUBLISH)).toBeDisabled();
        expect(spectator.query(REMOVE)).toBeDisabled();
    });

    it('should say why it was refused and keep the text', () => {
        create({ refusal: 'Замечание слишком длинное. Разделите его на несколько' });

        expect(spectator.query('[data-testid="remark-draft-refusal"]')).toHaveExactTrimmedText(
            'Замечание слишком длинное. Разделите его на несколько',
        );
        expect(spectator.query(TEXT)).toHaveValue('Нужен источник');
    });

    it('should only be read and removed once the edit takes no remarks', () => {
        create({}, false);

        expect(spectator.query(PUBLISH)).toBeNull();
        expect(spectator.query(REMOVE)).toBeTruthy();
    });

    it('should take the focus', () => {
        create();

        spectator.component.focus();

        expect(spectator.query(TEXT)).toBeFocused();
    });
});
