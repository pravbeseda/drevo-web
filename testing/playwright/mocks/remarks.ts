import { RemarkDto, RemarkListDto } from '@drevo-web/shared';

/** Create a RemarkDto with overrides */
export function createRemarkDto(overrides: Partial<RemarkDto> = {}, index = 1): RemarkDto {
    return {
        id: index,
        number: index,
        author: { id: 7, name: 'Ольга П.' },
        versionId: 99,
        text: `Замечание ${index}`,
        quote: null,
        writtenAt: '2027-01-05T20:40:11+00:00',
        allowed: [],
        ...overrides,
    };
}

/** Create a RemarkListDto of an edit that waits for a moderator, for a reader who may write on it */
export function createRemarkListDto(overrides: Partial<RemarkListDto> = {}): RemarkListDto {
    return {
        edit: {
            page: { id: 42, title: 'Тестовая статья' },
            author: { id: 41, name: 'Иван Петров' },
            isOpen: true,
            lastVersionId: 99,
        },
        canAdd: true,
        remarks: [],
        ...overrides,
    };
}

const FILLER = 'Каменный храм начали строить в 1846 году силами местных жителей, и строили двенадцать лет.';

/** A text with a link, bold, a heading, a footnote and a picture, as markup and as the backend formats it. */
export const remarkedText = {
    markup: [
        '@12@ *Троицкий храм* в селе ((Дубровка=Дубровке)).',
        '== История ==',
        'Первый храм сгорел весной[[Летопись прихода, с. 14]] 1842 года.',
        ...Array.from({ length: 40 }, () => FILLER),
        'Освятили его 4 июня.',
    ].join('\n\n'),
    html: [
        '<figure class="pic"><a href="/pictures/12"><img src="/images/thumbs/test.jpg" alt="Вид с запада" /></a>' +
            '<figcaption>Вид с запада</figcaption></figure>',
        '<p><b>Троицкий храм</b> в селе <a href="/articles/find/%D0%94" class="existlink">Дубровке</a>.</p>',
        '<h2 id="t1">История</h2>',
        '<p>Первый храм сгорел весной<a class="link-note" id="fnref1" href="#fn1">[1]</a> 1842 года.</p>',
        ...Array.from({ length: 40 }, () => `<p>${FILLER}</p>`),
        '<p>Освятили его 4 июня.</p><section class="footnotes"><div class="footnote" id="fn1">' +
            '<p><a class="link-source" href="#fnref1">[1]</a> Летопись прихода, с. 14</p></div></section>',
    ].join('\n'),
};

const UNCHANGED = Array.from({ length: 40 }, (_, index) => `Абзац ${index + 1}. ${FILLER}`);

/**
 * Two versions of a text: a figure and a word differ within the second line, the last paragraph is written anew,
 * and what stands between them did not change and is folded in a comparison.
 */
export const comparedTexts = {
    older: [
        'Троицкий храм.',
        'Его построили в 1850 году у старой реки.',
        ...UNCHANGED,
        'Сгорел весной, отстроен через двадцать лет.',
    ].join('\n'),
    newer: [
        'Троицкий храм.',
        'Его построили в 1852 году у реки.',
        ...UNCHANGED,
        'Ныне здесь стоит памятный крест, у которого служат молебны.',
    ].join('\n'),
};
