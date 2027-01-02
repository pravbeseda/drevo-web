import { mockLoggerProvider } from '@drevo-web/core/testing';
import { JsDiffEngine } from '@drevo-web/shared/diff';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { DiffViewComponent } from './diff-view.component';

describe('DiffViewComponent', () => {
    let spectator: Spectator<DiffViewComponent>;

    const createComponent = createComponentFactory({
        component: DiffViewComponent,
        providers: [mockLoggerProvider()],
        detectChanges: false,
    });

    beforeEach(() => {
        spectator = createComponent({
            props: {
                oldText: 'old content',
                newText: 'new content',
            },
        });
    });

    it('should create', () => {
        spectator.detectChanges();
        expect(spectator.component).toBeTruthy();
    });

    describe('collapsed mode', () => {
        it('should start with collapsed = true', () => {
            expect(spectator.component.collapsed()).toBe(true);
        });

        it('should toggle collapsed state on each call', () => {
            spectator.component.toggleCollapsed();
            expect(spectator.component.collapsed()).toBe(false);

            spectator.component.toggleCollapsed();
            expect(spectator.component.collapsed()).toBe(true);
        });

        describe('expanded rendering', () => {
            beforeEach(() => {
                spectator.component.toggleCollapsed();
            });

            it('should not collapse anything in expanded mode', () => {
                spectator.setInput({
                    oldText: 'old\nunchanged1\nunchanged2\n',
                    newText: 'new\nunchanged1\nunchanged2\n',
                });
                spectator.detectChanges();

                expect(spectator.component.diffHtml()).not.toContain('diff-collapsed-lines');
            });
        });

        describe('collapsed rendering', () => {
            it('should collapse group of 2+ consecutive unchanged lines', () => {
                spectator.setInput({
                    oldText: 'old\nunchanged1\nunchanged2\n',
                    newText: 'new\nunchanged1\nunchanged2\n',
                });
                spectator.detectChanges();

                expect(spectator.component.diffHtml()).toContain('Строк без изменений: 2');
            });

            it('should show the correct count in the collapsed block', () => {
                spectator.setInput({
                    oldText: 'old\nunchanged1\nunchanged2\nunchanged3\nunchanged4\n',
                    newText: 'new\nunchanged1\nunchanged2\nunchanged3\nunchanged4\n',
                });
                spectator.detectChanges();

                expect(spectator.component.diffHtml()).toContain('Строк без изменений: 4');
            });

            it('should NOT collapse a single unchanged line', () => {
                spectator.setInput({
                    oldText: 'old1\nunchanged\nold2\n',
                    newText: 'new1\nunchanged\nnew2\n',
                });
                spectator.detectChanges();

                expect(spectator.component.diffHtml()).not.toContain('diff-collapsed-lines');
            });

            it('should show changed lines with insert and delete spans', () => {
                spectator.setInput({
                    oldText: 'old\nunchanged1\nunchanged2\n',
                    newText: 'new\nunchanged1\nunchanged2\n',
                });
                spectator.detectChanges();

                const html = spectator.component.diffHtml();
                expect(html).toContain('diff-delete');
                expect(html).toContain('diff-insert');
            });

            it('should not create highlighted spans for whitespace-only changes', () => {
                spectator.setInput({
                    oldText: 'text\n   \n',
                    newText: 'text\n\t\n',
                });
                spectator.detectChanges();

                const html = spectator.component.diffHtml();
                expect(html).not.toMatch(/<span class="diff-(insert|delete)">\s*<\/span>/);
            });
        });
    });

    describe('for whoever marks words in it', () => {
        const OLD_TEXT = 'Храм построен в 1850 году.\nПервая\nВторая\nТретья\nКонец';
        const NEW_TEXT = 'Храм построен в 1852 году.\nПервая\nВторая\nТретья\nФинал';

        const placed = (): readonly string[] =>
            spectator.component
                .items()
                .flatMap(item => ('foldedLines' in item || item.from === undefined ? [] : [item]))
                .map(({ type, text, from = 0 }) => {
                    const source = type === 'delete' ? OLD_TEXT : NEW_TEXT;
                    return source.slice(from, from + text.length) === text ? `${type}:${text}` : `misplaced:${text}`;
                });

        beforeEach(() => {
            spectator.setInput({ oldText: OLD_TEXT, newText: NEW_TEXT });
            spectator.detectChanges();
        });

        it('should say where each piece it draws stands, a removed one in the old text and the rest in the new', () => {
            expect(placed()).toEqual([
                'equal:Храм построен в ',
                'delete:1850',
                'insert:1852',
                'equal: году.',
                'delete:Конец',
                'insert:Финал',
            ]);
            const from = NEW_TEXT.indexOf('Первая');
            const to = NEW_TEXT.indexOf('Третья') + 'Третья'.length;
            expect(spectator.component.items()).toContainEqual({ foldedLines: 3, from, to });
        });

        it('should say it of the unfolded lines as well, and draw them', () => {
            spectator.component.unfold();
            spectator.detectChanges();

            expect(placed()).toContain('equal: году.\nПервая\nВторая\nТретья\n');
            expect(spectator.component.content()?.textContent).toContain('Вторая');
        });

        // JsDiff passes over some blanks, and what it gives is what readers are used to see.
        it.each([
            ['old\n\none', 'new\none'],
            ['один  два три', 'один два пять'],
            ['а ́кот', 'а ́кит'],
        ])('should draw %j against %j as the engine gives it', (oldText, newText) => {
            spectator.setInput({ oldText, newText });
            spectator.component.unfold();
            spectator.detectChanges();

            const given = new JsDiffEngine().computeDiff(oldText, newText);
            expect(spectator.component.content()?.textContent).toBe(given.map(({ text }) => text).join(''));
            expect(spectator.queryAll('[data-testid="diff-content"] > span')).toHaveLength(
                given.filter(({ type }) => type !== 'equal').length,
            );
        });

        it('should know what changed between the texts', () => {
            expect(spectator.component.changes()).toContainEqual({ fromA: 16, toA: 20, fromB: 16, toB: 20 });
        });
    });
});
