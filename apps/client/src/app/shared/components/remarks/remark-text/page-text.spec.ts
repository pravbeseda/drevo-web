import { rangeInPage, readPageText } from './page-text';

function page(html: string): HTMLElement {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.replaceChildren(root);
    return root;
}

/** A browser range over the words between `|` and `|` of the html. */
function select(html: string): { readonly root: HTMLElement; readonly range: Range } {
    const root = page(html);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let isOpen = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node as Text;
        for (let at = text.data.indexOf('|'); at >= 0; at = text.data.indexOf('|')) {
            text.deleteData(at, 1);
            if (isOpen) {
                range.setEnd(text, at);
            } else {
                range.setStart(text, at);
            }
            isOpen = true;
        }
    }
    return { root, range };
}

const chosen = (html: string): string | undefined => {
    const { root, range } = select(html);
    const text = readPageText(root);
    const found = rangeInPage(text, range);
    return found && text.text.slice(found.from, found.to);
};

describe('readPageText', () => {
    it.each([
        ['gives every block a line of its own', '<p>Раз</p><p>Два</p>', 'Раз\nДва\n'],
        ['does not double the formatter’s own line breaks', '<p>Раз</p>\n\n<p>Два</p>\n', 'Раз\nДва\n'],
        [
            'reads through a link, bold and a footnote',
            '<p>в <a>селе</a> <b>Дубровка</b><sup>[1]</sup>.</p>',
            'в селе Дубровка[1].\n',
        ],
        ['starts a line at a break', '<p>Раз<br>Два</p>', 'Раз\nДва\n'],
        ['keeps the items of a list apart', '<ul>\n<li>Раз</li>\n<li>Два</li></ul>', 'Раз\nДва\n'],
        ['leaves out what no reader sees', '<p>Раз</p><style>p{}</style><script>1</script>', 'Раз\n'],
    ])('%s', (_case, html, expected) => {
        expect(readPageText(page(html)).text).toBe(expected);
    });

    it('says the same with a mark and its badge in the text', () => {
        const html = '<p>Он <mark>сгорел</mark><button data-label="3"></button> весной</p>';

        expect(readPageText(page(html)).text).toBe('Он сгорел весной\n');
    });
});

describe('rangeInPage', () => {
    it.each([
        ['within one node', '<p>Он |сгорел весной| 1842 года.</p>', 'сгорел весной'],
        ['through a link and bold', '<p>храм в |селе <a>Дубр</a>овка, <b>при|ход</b></p>', 'селе Дубровка, при'],
        ['over two paragraphs', '<p>в 1842 |году.</p><p>Каменный| храм</p>', 'году.\nКаменный'],
        ['in a later line of one node', '<p>Имя: Иван\nГод: 1900\nМесто: |Курск|\nСан: иерей</p>', 'Курск'],
        ['in the first line of one node', '<p>|Храм| Спаса\nстоит на горе.</p>', 'Храм'],
        ['after a node that is a line break', '<p>Он <b>сгорел</b>\nвесной |1842| года.</p>', '1842'],
        ['without the spaces around it', '<p>Он| сгорел |весной</p>', 'сгорел'],
    ])('should find the words %s', (_case, html, expected) => {
        expect(chosen(html)).toBe(expected);
    });

    it('should end with the paragraph that a triple click chooses, which runs to the start of the next one', () => {
        const root = page('<p>Раз два</p><p>Три</p>');
        const range = document.createRange();
        range.setStart(root.children[0].childNodes[0], 0);
        range.setEnd(root.children[1], 0);

        expect(rangeInPage(readPageText(root), range)).toEqual({ from: 0, to: 7 });
    });

    it('should find nothing in a range without a letter', () => {
        expect(chosen('<p>Он| |сгорел</p>')).toBeUndefined();
    });
});
