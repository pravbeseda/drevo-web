import { clearMarks, findMarks, frameMarks, paintMark } from './page-marks';
import { rangeInPage, readPageText } from './page-text';
import { quoteWords } from './quote-words';
import { FoundWords, RemarkSurface, TextMark } from './remark-surface';
import { RemarkQuote } from '@drevo-web/shared';
import { joinPlaces, PlaceMap } from '@drevo-web/shared/places';

/** The text of one version as its page shows it, formatted: the places in the markup are joined with the page. */
export class PageSurface implements RemarkSurface {
    private joined: { readonly pageText: string; readonly places: PlaceMap } | undefined;

    constructor(
        /** The element that holds the formatted text. */
        private readonly text: HTMLElement,
        /** The markup the text was formatted from. */
        private readonly markup: string,
        private readonly versionId: number,
    ) {}

    find({ place }: RemarkQuote): FoundWords | undefined {
        return place?.versionId === this.versionId ? { from: place.from, to: place.to, order: place.from } : undefined;
    }

    paint(marks: readonly TextMark[], onBadgePressed: (key: string) => void): ReadonlySet<string> {
        this.clear();
        if (marks.length > 0) {
            const readChunks = (): ReturnType<typeof readPageText>['chunks'] => readPageText(this.text).chunks;
            const places = this.joinPlaces(readPageText(this.text).text);
            marks.forEach(mark => paintMark(readChunks, places.toPage(mark), mark, onBadgePressed));
        }
        // A place may also be in what the formatter does not show.
        return new Set(marks.map(({ key }) => key).filter(key => findMarks(this.text, key).length > 0));
    }

    frame(key: string | undefined): void {
        frameMarks(this.text, key);
    }

    show(key: string): void {
        findMarks(this.text, key).at(0)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    read(selection: Selection, range: Range): RemarkQuote | undefined {
        if (!this.text.contains(range.commonAncestorContainer)) {
            return undefined;
        }
        const pageText = readPageText(this.text);
        const onPage = rangeInPage(pageText, range);
        if (!onPage) {
            return undefined;
        }
        const inMarkup = this.joinPlaces(pageText.text).toMarkup(onPage);
        return {
            // Not out of the page's text, which has the folded comments and translations as well.
            text: quoteWords(selection.toString()),
            place: inMarkup && { versionId: this.versionId, from: inMarkup.from, to: inMarkup.to },
        };
    }

    clear(): void {
        clearMarks(this.text);
    }

    /** Made once for a text. The text changes only where the article itself rewords a button, «Развернуть» to «Свернуть». */
    private joinPlaces(pageText: string): PlaceMap {
        if (this.joined?.pageText !== pageText) {
            this.joined = { pageText, places: joinPlaces(this.markup, pageText) };
        }
        return this.joined.places;
    }
}
