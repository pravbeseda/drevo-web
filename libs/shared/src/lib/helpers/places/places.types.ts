/** A stretch of a text in UTF-16 code units; `to` is not included. */
export interface TextRange {
    readonly from: number;
    readonly to: number;
}

export interface PlaceMap {
    /** Where the words of the page stand in the markup; undefined when they stand in none, as a picture's caption. */
    toMarkup(onPage: TextRange): TextRange | undefined;
    /** The pieces of the page a range of the markup is shown as: a footnote inside the words stands at the foot. */
    toPage(inMarkup: TextRange): readonly TextRange[];
}
