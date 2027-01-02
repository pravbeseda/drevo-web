import type { TextChange } from '../../helpers/align-diff';
import { diffUrl, versionUrl } from '../../helpers/page-kind';
import { RemarkBarComponent } from './remark-bar/remark-bar.component';
import { RemarkCardComponent, RemarkLink } from './remark-card/remark-card.component';
import { RemarkDraftComponent } from './remark-draft/remark-draft.component';
import { sortByPlace } from './remark-places';
import { MarkLook, RemarkSurface, TextMark } from './remark-text/remark-surface';
import { RemarkTextComponent } from './remark-text/remark-text.component';
import { RemarksStore } from './remarks.store';
import { DOCUMENT } from '@angular/common';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    input,
    OnInit,
    signal,
    viewChild,
    viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ApprovalStatus, PageKind, Remark, RemarkQuote } from '@drevo-web/shared';
import { ButtonComponent } from '@drevo-web/ui/button';
import { ScrollbarDirective } from '@drevo-web/ui/scrollbar';
import { SpinnerComponent } from '@drevo-web/ui/spinner';
import { skip } from 'rxjs/operators';

/** A remark with what its card needs of the version on the screen. */
interface CardItem {
    readonly key: string;
    readonly remark: Remark;
    /** Where its words stand, when they are not on the screen. */
    readonly elsewhere?: RemarkLink;
}

/** What marks the words of a remark in the text, and its card in the list: published remarks and drafts have ids of their own. */
const remarkKey = (id: number): string => `remark-${id}`;
const draftKey = (id: number): string => `draft-${id}`;

function isSameMark(a: TextMark, b: TextMark | undefined): boolean {
    return (
        a.key === b?.key &&
        a.label === b.label &&
        a.from === b.from &&
        a.to === b.to &&
        a.isOlder === b.isOlder &&
        a.order === b.order &&
        isSameLeft(a.unchanged ?? [], b.unchanged ?? [])
    );
}

/** Each view of a comparison finds the changes in its own way: it leaves other stretches of the same words, or pairs them with another place. */
function isSameLeft(a: readonly TextChange[], b: readonly TextChange[]): boolean {
    return (
        a.length === b.length &&
        a.every(({ fromA, toA, fromB, toB }, index) => {
            const other = b[index];
            return fromA === other.fromA && toA === other.toA && fromB === other.fromB && toB === other.toB;
        })
    );
}

/**
 * The remarks on the edit a version belongs to: the list beside the text, the reader's drafts of new
 * ones, the marks on the words in the text, and the way from each to the other.
 *
 * On trial: a page loads it only for a reader who has turned `RemarksFlagService` on, and builds it anew
 * for every version, so that only `approved` and the surface change. Its host makes no box: the list and
 * the bar take their places in the grid of the page.
 */
@Component({
    selector: 'app-remarks',
    imports: [
        ButtonComponent,
        RemarkBarComponent,
        RemarkCardComponent,
        RemarkDraftComponent,
        RemarkTextComponent,
        ScrollbarDirective,
        SpinnerComponent,
    ],
    providers: [RemarksStore],
    templateUrl: './remarks.component.html',
    styleUrl: './remarks.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { '[class.two-texts]': 'isByTwoTexts()' },
})
export class RemarksComponent implements OnInit {
    readonly kind = input.required<PageKind>();
    readonly versionId = input.required<number>();
    /** A decision on the version, which may be made on this very page, changes what may be done with the remarks. */
    readonly approved = input.required<ApprovalStatus>();
    /** The text on the screen the remarks are marked in. */
    readonly surface = input.required<RemarkSurface>();
    /** Two texts side by side leave the list its place beside them on a wider page only. */
    readonly isByTwoTexts = input<boolean>(false);

    protected readonly store = inject(RemarksStore);
    private readonly injector = inject(Injector);
    private readonly document = inject(DOCUMENT);

    private readonly remarkText = viewChild(RemarkTextComponent);
    private readonly cards = viewChildren(RemarkCardComponent);
    private readonly draftForms = viewChildren(RemarkDraftComponent);

    /** The remark or the draft the reader looks at now. */
    protected readonly focusedKey = signal<string | undefined>(undefined);
    /** The one whose words the reader has jumped to. */
    private readonly jumpedKey = signal<string | undefined>(undefined);
    /** The words chosen in the text. */
    protected readonly chosen = signal<RemarkQuote | undefined>(undefined);
    private isBarPressed = false;

    protected readonly countLabel = computed(() => {
        const count = this.store.list()?.remarks.length ?? 0;
        return count > 0 ? `Замечаний: ${count}` : 'Замечаний пока нет';
    });

    protected readonly cardItems = computed<readonly CardItem[]>(() => {
        const list = this.store.list();
        const surface = this.surface();
        return sortByPlace(list?.remarks ?? [], quote => surface.find(quote)).map(remark => ({
            key: remarkKey(remark.id),
            remark,
            elsewhere: list && this.findElsewhere(remark, list.edit.pageId),
        }));
    });

    /** Compared by what is painted: a letter typed in a draft must not paint the text anew. */
    protected readonly marks = computed<readonly TextMark[]>(
        () => [
            ...this.cardItems().flatMap(({ key, remark: { quote, number } }) =>
                this.toMarks(quote, { key, label: `${number}`, title: `Замечание ${number}`, isDraft: false }),
            ),
            ...this.store.drafts().flatMap(({ id, quote }) =>
                this.toMarks(quote, {
                    key: draftKey(id),
                    label: 'черновик',
                    title: 'Черновик замечания',
                    isDraft: true,
                }),
            ),
        ],
        { equal: (a, b) => a.length === b.length && a.every((mark, index) => isSameMark(mark, b.at(index))) },
    );

    /** What the remark jumped to says: on a narrow screen its card is far above the words. */
    protected readonly jumpedText = computed(() => {
        const key = this.jumpedKey();
        const remark = this.store.list()?.remarks.find(({ id }) => remarkKey(id) === key);
        const draft = this.store.drafts().find(({ id }) => draftKey(id) === key);
        return remark ? `№ ${remark.number}: ${remark.text}` : draft && `Черновик: ${draft.text}`;
    });

    protected readonly draftKey = draftKey;

    constructor() {
        toObservable(this.approved)
            .pipe(skip(1), takeUntilDestroyed())
            .subscribe(() => this.store.refresh());
    }

    ngOnInit(): void {
        this.store.open(this.kind(), this.versionId());
    }

    protected addDraft(quote?: RemarkQuote): void {
        const key = draftKey(this.store.addDraft(quote));
        this.focusedKey.set(key);
        afterNextRender(() => this.bringUp(key), { injector: this.injector });
    }

    protected isInText(key: string): boolean {
        return this.remarkText()?.markedKeys().has(key) ?? false;
    }

    /** From a card to the words. */
    protected showWords(key: string): void {
        this.focusedKey.set(key);
        this.jumpedKey.set(key);
        this.remarkText()?.show(key);
    }

    /** From the words to a card. */
    protected showCard(key: string): void {
        this.focusedKey.set(key);
        this.jumpedKey.set(undefined);
        this.bringUp(key);
    }

    protected showJumpedCard(): void {
        const key = this.jumpedKey();
        if (key !== undefined) {
            this.showCard(key);
        }
    }

    /** A finger on the bar lets the selection go before the press is heard, and the words must outlive that. */
    protected holdWords(): void {
        this.isBarPressed = true;
    }

    protected onWordsChosen(quote: RemarkQuote | undefined): void {
        if (quote || !this.isBarPressed) {
            this.chosen.set(quote);
            this.isBarPressed = false;
        }
    }

    protected writeAboutWords(): void {
        const quote = this.chosen();
        this.letWordsGo();
        this.addDraft(quote);
    }

    protected letWordsGo(): void {
        this.chosen.set(undefined);
        this.isBarPressed = false;
        this.document.getSelection()?.removeAllRanges();
    }

    private bringUp(key: string): void {
        this.cards()
            .find(card => remarkKey(card.remark().id) === key)
            ?.bringUp();
        this.draftForms()
            .find(form => draftKey(form.draft().id) === key)
            ?.focus();
    }

    private toMarks(quote: RemarkQuote | undefined, look: MarkLook): readonly TextMark[] {
        const found = quote && this.surface().find(quote);
        return found ? [{ ...look, ...found }] : [];
    }

    /** The comparison and not the older version's page: that version may be of another edit, whose list lacks the remark. */
    private findElsewhere({ quote, versionId }: Remark, pageId: number): RemarkLink | undefined {
        if (!quote || this.surface().find(quote)) {
            return undefined;
        }
        const quotedId = quote.place?.versionId ?? versionId;
        if (quotedId !== versionId) {
            return {
                url: diffUrl(this.kind(), versionId, quotedId),
                label: 'Открыть сравнение, где видны эти слова',
            };
        }
        return versionId === this.versionId()
            ? undefined
            : {
                  url: versionUrl(this.kind(), pageId, versionId),
                  label: 'Открыть версию, к которой написано замечание',
              };
    }
}
