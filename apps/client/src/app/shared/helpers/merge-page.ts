/**
 * The loaded rows with the next page below them. A row added on the server meanwhile shifts the pages,
 * so the page can repeat a loaded row: that one keeps its place and takes the fresher data.
 */
export function mergePage<T>(loaded: readonly T[], page: readonly T[], idOf: (row: T) => number): readonly T[] {
    return [...new Map([...loaded, ...page].map(row => [idOf(row), row])).values()];
}
