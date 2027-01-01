import { fastestRunMs } from '../../testing/fastest-run';
import { joinPlaces } from './index';
import type { TextRange } from './index';

const LONG_ADDRESS = 'https://eparhia.example/eparhiya/duhovenstvo/ust-kamenogorskij-okrug/1567-ierej-aleksandr.html';
// Ten times the text: linear work takes about 10 times as long, quadratic 100. Halfway on that scale, so that
// neither a loaded CI runner nor the collector's share in the longer run decides it.
const TIMES_LONGER = 10;
const MAX_GROWTH = 40;
/** About a third of a second is usual, without the limit on edits it is minutes. */
const MAX_GIVE_UP_MS = 3000;

function rangeOf(text: string, part: string, occurrence = 1): TextRange {
    let from = -1;
    for (let i = 0; i < occurrence; i++) {
        from = text.indexOf(part, from + 1);
        if (from < 0) throw new Error(`"${part}" stands fewer than ${occurrence} times in "${text}"`);
    }
    return { from, to: from + part.length };
}

function inMarkup(markup: string, page: string, picked: string, occurrence = 1): string | undefined {
    const range = joinPlaces(markup, page).toMarkup(rangeOf(page, picked, occurrence));
    return range && markup.slice(range.from, range.to);
}

function onPage(markup: string, page: string, stored: string, occurrence = 1): string[] {
    return joinPlaces(markup, page)
        .toPage(rangeOf(markup, stored, occurrence))
        .map(piece => page.slice(piece.from, piece.to));
}

interface Example {
    readonly name: string;
    readonly markup: string;
    readonly page: string;
    readonly picked: string;
    readonly stored: string;
    /** Only where the formatter adds words between the picked ones. */
    readonly painted?: readonly string[];
}

const EXAMPLES: readonly Example[] = [
    {
        name: 'plain words',
        markup: 'Родился в городе Курске в семье священника.',
        page: 'Родился в городе Курске в семье священника.',
        picked: 'в городе Курске',
        stored: 'в городе Курске',
    },
    {
        name: 'a part of a word',
        markup: 'Родился в *Курске*.',
        page: 'Родился в Курске.',
        picked: 'урск',
        stored: 'урск',
    },
    {
        name: 'punctuation at the edges',
        markup: 'Книга «((Исповедь))» (397), перевод.',
        page: 'Книга «Исповедь» (397), перевод.',
        picked: '«Исповедь» (397),',
        stored: '«((Исповедь))» (397),',
    },
    {
        name: 'a link without a label',
        markup: 'Праздник ((Пасха)) весной.',
        page: 'Праздник Пасха весной.',
        picked: 'Пасха',
        stored: 'Пасха',
    },
    {
        name: 'a link with an empty label',
        markup: 'Праздник ((Пасха=)) весной.',
        page: 'Праздник Пасха весной.',
        picked: 'Пасха весной',
        stored: 'Пасха=)) весной',
    },
    {
        name: 'a link with spaces inside, which touches the next word',
        markup: 'В июне ((1854 ))года и ((Курск = Курске ))же.',
        page: 'В июне 1854года и Курскеже.',
        picked: '1854года и Курскеже',
        stored: '1854 ))года и ((Курск = Курске ))же',
    },
    {
        name: 'from plain words into the label of a link',
        markup: 'Служил в ((Храм Спаса=храме Спаса)) долго.',
        page: 'Служил в храме Спаса долго.',
        picked: 'Служил в храме',
        stored: 'Служил в ((Храм Спаса=храме',
    },
    {
        name: 'a label that ends in a bracket',
        markup: 'Поехал с ((Симеон=Лугвением (Симеоном))), сыном.',
        page: 'Поехал с Лугвением (Симеоном), сыном.',
        picked: 'Лугвением (Симеоном), сыном',
        stored: 'Лугвением (Симеоном))), сыном',
    },
    {
        name: 'links within brackets',
        markup: 'Будилович (((1822)) - ((1882))), протоиерей.',
        page: 'Будилович (1822 - 1882), протоиерей.',
        picked: '1822 - 1882), протоиерей',
        stored: '1822)) - ((1882))), протоиерей',
    },
    {
        name: 'bold, also inside a word',
        markup: 'Это *очень* важное пред*логом* слово.',
        page: 'Это очень важное предлогом слово.',
        picked: 'очень важное предлогом',
        stored: 'очень* важное пред*логом',
    },
    {
        name: 'italic',
        markup: 'Книга _О граде Божием_ издана.',
        page: 'Книга О граде Божием издана.',
        picked: 'Божием издана',
        stored: 'Божием_ издана',
    },
    {
        name: 'a signature',
        markup: 'Текст статьи.\n\n~Иван Петров~',
        page: 'Текст статьи.\nИван Петров',
        picked: 'Иван Петров',
        stored: 'Иван Петров',
    },
    {
        name: 'signs that are no marks',
        markup: 'Длина 5 * 3 метра и ~5 вёрст с 2_3 домами.',
        page: 'Длина 5 * 3 метра и ~5 вёрст с 2_3 домами.',
        picked: '* 3 метра и ~5 вёрст с 2_3',
        stored: '* 3 метра и ~5 вёрст с 2_3',
    },
    {
        name: 'a stress mark',
        markup: "Старый за'мок и вода' рядом.",
        page: 'Старый за\u0301мок и вода\u0301 рядом.',
        picked: 'за\u0301мок и вода\u0301',
        stored: "за'мок и вода'",
    },
    {
        name: 'headings of both levels',
        markup: '== Жизнь ==\nРодился.\n=== Ранние ((Год=годы)) ===\nУчился.',
        page: 'Жизнь\nРодился.\nРанние годы\nУчился.',
        picked: 'Жизнь\nРодился.\nРанние годы\nУчился',
        stored: 'Жизнь ==\nРодился.\n=== Ранние ((Год=годы)) ===\nУчился',
    },
    {
        name: 'a list that opens with a bold word',
        markup: '* *Первая* книга\n* Вторая книга\n** Часть\n# Раз',
        page: 'Первая книга\nВторая книга\nЧасть\nРаз',
        picked: 'Первая книга\nВторая книга\nЧасть\nРаз',
        stored: 'Первая* книга\n* Вторая книга\n** Часть\n# Раз',
    },
    {
        name: 'an indent',
        markup: 'Начало.\n:Отступ первый\n::Отступ второй',
        page: 'Начало.\nОтступ первый\nОтступ второй',
        picked: 'первый\nОтступ второй',
        stored: 'первый\n::Отступ второй',
    },
    {
        name: 'a quote of two levels',
        markup: '> Первая строка\n>> Вторая строка\n\nОтвет.',
        page: 'Первая строка\nВторая строка\nОтвет.',
        picked: 'строка\nВторая',
        stored: 'строка\n>> Вторая',
    },
    {
        name: 'comments, also an empty one and one before an item of a list',
        markup: 'Слово [*проверить\nгод*]живое[**] здесь.\n[*нет*]* Пункт',
        page: 'Слово живое здесь.\nПункт',
        picked: 'Слово живое здесь.\nПункт',
        stored: 'Слово [*проверить\nгод*]живое[**] здесь.\n[*нет*]* Пункт',
    },
    {
        name: 'a note and a comment left open',
        markup: 'Слово [*раз и [[два *три* конец.',
        page: 'Слово [*раз и [[два три конец.',
        picked: '[*раз и [[два три конец',
        stored: '[*раз и [[два *три* конец',
    },
    {
        name: 'nowiki',
        markup: 'Пишут <nowiki>((Пасха=праздник))</nowiki> так.',
        page: 'Пишут ((Пасха=праздник)) так.',
        picked: '((Пасха=праздник)) так',
        stored: '((Пасха=праздник))</nowiki> так',
    },
    {
        name: 'inline code',
        markup: 'Код `*жирный* [[текст]]` виден.',
        page: 'Код *жирный* [[текст]] виден.',
        picked: '*жирный* [[текст',
        stored: '*жирный* [[текст',
    },
    {
        name: 'pictures with a caption and without',
        markup: 'Слово перед @12@ словом @-13@ после.',
        page: 'Храм Спаса\nСлово перед словом  после.',
        picked: 'перед словом  после',
        stored: 'перед @12@ словом @-13@ после',
    },
    {
        name: 'a mark of a map, a video and a category',
        markup: 'Храм {{Метка: 56.1, 69.4, действующие, "Храм"}}стоит {{youtube:abc12}}на {{Храмы}}горе.',
        page: 'Храм стоит\nна горе.',
        picked: 'Храм стоит\nна горе',
        stored: 'Храм {{Метка: 56.1, 69.4, действующие, "Храм"}}стоит {{youtube:abc12}}на {{Храмы}}горе',
    },
    {
        name: 'a video between two words',
        markup: 'Слово{{youtube:abc12}}дело идёт.',
        page: 'Слово\nдело идёт.',
        picked: 'Слово\nдело',
        stored: 'Слово{{youtube:abc12}}дело',
    },
    {
        name: 'a map',
        markup: 'Адрес: ((Карты: 55.7, 37.6, 15)) Москва.',
        page: 'Адрес: Яндекс.Карта, Google-карта\n Москва.',
        picked: 'Адрес: Яндекс.Карта, Google-карта\n Москва',
        stored: 'Адрес: ((Карты: 55.7, 37.6, 15)) Москва',
        painted: ['Адрес:', 'Москва'],
    },
    {
        name: 'a web address within brackets',
        markup: 'Сайт (http://www.example.ru/a_b_c) открыт.',
        page: 'Сайт (http://www.example.ru/a_b_c) открыт.',
        picked: 'http://www.example.ru/a_b_c) открыт',
        stored: 'http://www.example.ru/a_b_c) открыт',
    },
    {
        name: 'a shortened web address',
        markup: `Сайт ${LONG_ADDRESS} работает.`,
        page: `Сайт ${LONG_ADDRESS.slice(0, 60)}...tml работает.`,
        picked: `${LONG_ADDRESS.slice(0, 60)}...tml`,
        stored: LONG_ADDRESS,
    },
    {
        name: 'a web address shown decoded',
        markup: 'См. https://ru.example.org/%D0%AD%D0%A1+%FF там.',
        page: 'См. https://ru.example.org/ЭС ? там.',
        picked: 'https://ru.example.org/ЭС',
        stored: 'https://ru.example.org/%D0%AD%D0%A1',
    },
    {
        name: 'what follows an address with an encoded emoji',
        markup: 'См. http://example.org/%F0%9F%98%80 и *далее* там.',
        page: 'См. http://example.org/😀 и далее там.',
        picked: '😀 и далее',
        stored: '%F0%9F%98%80 и *далее',
    },
    {
        name: 'the columns of a Bible verse',
        markup: '#1#В начале сотворил Бог|Въ началѣ сотвори Богъ',
        page: 'Свернуть | Скрыть русский перевод\n1 В начале сотворил Бог\n1 Въ началѣ сотвори Богъ',
        picked: 'Бог\n1 Въ началѣ',
        stored: 'Бог|Въ началѣ',
        painted: ['Бог', 'Въ началѣ'],
    },
    {
        name: 'the chapters of a book of the Bible',
        markup: 'Бытие Главы(Быт,3,2) Начало.',
        page: 'Бытие\nГлавы: 1 2 3\nНачало.',
        picked: 'Бытие\nГлавы: 1 2 3\nНачало',
        stored: 'Бытие Главы(Быт,3,2) Начало',
        painted: ['Бытие', 'Начало'],
    },
    {
        name: 'the number of articles',
        markup: 'Всего %%COUNT%% статей, в словнике %%COUNT12%%.',
        page: 'Всего 30000 статей, в словнике 12.',
        picked: 'Всего 30000 статей',
        stored: 'Всего %%COUNT%% статей',
        painted: ['Всего', 'статей'],
    },
    {
        name: 'emoji',
        markup: 'Радость 😀 велика и 👨‍👩‍👧 *семья* тоже.',
        page: 'Радость 😀 велика и 👨‍👩‍👧 семья тоже.',
        picked: 'велика и 👨‍👩‍👧 семья',
        stored: 'велика и 👨‍👩‍👧 *семья',
    },
];

describe('joinPlaces', () => {
    describe.each(EXAMPLES)('$name', ({ markup, page, picked, stored, painted }) => {
        it('should find the picked words in the markup', () => {
            expect(inMarkup(markup, page, picked)).toBe(stored);
        });

        it('should paint the stored words where they were picked', () => {
            expect(onPage(markup, page, stored)).toEqual(painted ?? [picked]);
        });
    });

    describe('words that stand on the page more than once', () => {
        const markup = 'Имя: Иван\n\nГод: 1900\n\nИмя: ((Иоанн=Иван))\n\nГод: 1901';
        const page = 'Имя: Иван\nГод: 1900\nИмя: Иван\nГод: 1901';

        it('should tell the second from the first', () => {
            expect(inMarkup(markup, page, 'Имя: Иван', 2)).toBe('Имя: ((Иоанн=Иван');
        });

        it('should paint the second alone', () => {
            expect(joinPlaces(markup, page).toPage(rangeOf(markup, 'Иван', 2))).toEqual([rangeOf(page, 'Иван', 2)]);
        });
    });

    it('should tell the columns of a Bible verse apart when they read the same', () => {
        const markup = '#1#Слово Бог|Слово Бог';
        const page = '1 Слово Бог\n1 Слово Бог';
        const places = joinPlaces(markup, page);

        expect(places.toMarkup(rangeOf(page, 'Слово Бог', 1))).toEqual(rangeOf(markup, 'Слово Бог', 1));
        expect(places.toMarkup(rangeOf(page, 'Слово Бог', 2))).toEqual(rangeOf(markup, 'Слово Бог', 2));
    });

    describe('words with no place', () => {
        it('should give none for the caption of a picture, also when the text opens with the same words', () => {
            const markup = 'Начало.\n\n@12@Храм Спаса стоит на горе.';
            const page = 'Начало.\nХрам Спаса\nХрам Спаса стоит на горе.';

            expect(inMarkup(markup, page, 'Храм Спаса', 1)).toBeUndefined();
            expect(inMarkup(markup, page, 'Храм Спаса', 2)).toBe('Храм Спаса');
        });

        it.each([
            {
                name: 'the heading above it',
                markup: 'Начало.\n\n== Храм Спаса ==\n\n@12@Стоит на горе.',
                page: 'Начало.\nХрам Спаса\nХрам Спаса\nСтоит на горе.',
                shown: 1,
            },
            {
                name: 'the heading below it',
                markup: 'Начало.\n\n@12@ ==Храм Спаса==\n\nСтоит на горе.',
                page: 'Начало.\nХрам Спаса\nХрам Спаса\nСтоит на горе.',
                shown: 2,
            },
            {
                name: 'the item of a list it stands in',
                markup: '* Храм Покрова\n* Храм Спаса @12@\n* Храм Троицы',
                page: 'Храм Покрова\nХрам Спаса \nХрам Спаса\nХрам Троицы',
                shown: 1,
            },
            {
                name: 'the first line of its paragraph',
                markup: 'Начало.\n\nХрам Спаса\nстоит @12@ на горе.',
                page: 'Начало.\nХрам Спаса\nХрам Спаса\nстоит на горе.',
                shown: 2,
            },
            {
                name: 'the heading above it and the caption of another picture',
                markup: '== Храм Спаса ==\n@12@@13@Стоит на горе.',
                page: 'Храм Спаса\nХрам Спаса\nХрам Спаса\nСтоит на горе.',
                shown: 1,
            },
        ])('should tell a caption from $name when both read the same', ({ markup, page, shown }) => {
            const places = joinPlaces(markup, page);
            const copies = page.split('Храм Спаса').length - 1;

            for (let copy = 1; copy <= copies; copy++) {
                const expected = copy === shown ? rangeOf(markup, 'Храм Спаса') : undefined;
                expect(places.toMarkup(rangeOf(page, 'Храм Спаса', copy))).toEqual(expected);
            }
        });

        it('should keep the places around a picture that is not there any more', () => {
            const markup = 'Храм Спаса\n\n@12@\n\nСтоит на горе.';
            const page = 'Храм Спаса\nСтоит на горе.';

            expect(inMarkup(markup, page, 'Храм Спаса')).toBe('Храм Спаса');
            expect(inMarkup(markup, page, 'Стоит на горе')).toBe('Стоит на горе');
        });

        it('should tell the line of sources from the same line of the text above it', () => {
            const markup = 'Новость дня.\n\n~Патриархия.ru~\n\n!http://www.patriarchia.ru/db/text/1.html';
            const page = 'Новость дня.\nПатриархия.ru\nПатриархия.ru';

            expect(inMarkup(markup, page, 'Патриархия.ru', 1)).toBe('Патриархия.ru');
            expect(inMarkup(markup, page, 'Патриархия.ru', 2)).toBeUndefined();
        });

        it('should give none for the line of sources', () => {
            const markup = 'Сайт Patriarchia.ru сообщил.\n\n!http://www.patriarchia.ru/db/text/1.html';
            const page = 'Сайт Patriarchia.ru сообщил.\nPatriarchia.ru';

            expect(inMarkup(markup, page, 'Patriarchia.ru', 2)).toBeUndefined();
            expect(onPage(markup, page, '!http://www.patriarchia.ru/db/text/1.html')).toEqual([]);
        });

        it('should paint nothing for a mark that is not shown', () => {
            expect(onPage('В ((Храм Спаса=церкви)) тихо.', 'В церкви тихо.', 'Храм Спаса')).toEqual([]);
        });

        it('should give none for an empty range or an empty text', () => {
            expect(joinPlaces('Слово', 'Слово').toMarkup({ from: 2, to: 2 })).toBeUndefined();
            expect(joinPlaces('Слово', 'Слово').toPage({ from: 2, to: 2 })).toEqual([]);
            expect(joinPlaces('', '').toMarkup({ from: 0, to: 1 })).toBeUndefined();
        });
    });

    describe('notes', () => {
        const markup = 'Он служил в храме[[Запись в ((Книга=книге)).]] много лет[[Там же.]] и умер[[Там же.]] в Туле.';
        const page = 'Он служил в храме[1] много лет[2] и умер[2] в Туле.\n[1] Запись в книге.\n[2] Там же.';

        it('should find words of a note inside the text it stands in', () => {
            expect(inMarkup(markup, page, 'Запись в книге')).toBe('Запись в ((Книга=книге');
        });

        it('should find words around a note', () => {
            expect(inMarkup(markup, page, 'храме[1] много')).toBe('храме[[Запись в ((Книга=книге)).]] много');
        });

        it('should give no place to the number of a note', () => {
            expect(inMarkup(markup, page, '[1]')).toBeUndefined();
        });

        it('should paint a note inside the words as a piece of its own', () => {
            expect(onPage(markup, page, 'храме[[Запись в ((Книга=книге)).]] много')).toEqual([
                'храме[1] много',
                'Запись в книге.',
            ]);
        });

        it('should paint a repeated note, shown only once, from any place it stands in', () => {
            expect(onPage(markup, page, 'Там же', 1)).toEqual(['Там же']);
            expect(onPage(markup, page, 'умер[[Там же.]] в')).toEqual(['умер[2] в', 'Там же.']);
        });

        it('should keep a caption between two lines out of the painted pieces', () => {
            expect(
                onPage('Первая.\n\n@5@\n\nВторая.', 'Первая.\nКолокольня\nВторая.', 'Первая.\n\n@5@\n\nВторая'),
            ).toEqual(['Первая.', 'Вторая']);
        });
    });

    it('should keep the places around words that differ', () => {
        const markup = 'Служил в Курске.\n\nПотом в Орле был диаконом.\n\nУмер в Туле.';
        const page = 'Служил в Курске.\nПотом в Брянске был диаконом.\nУмер в Туле.';

        expect(inMarkup(markup, page, 'Потом в Брянске был')).toBe('Потом в Орле был');
        expect(inMarkup(markup, page, 'Брянске')).toBeUndefined();
        expect(inMarkup(markup, page, 'Умер')).toBe('Умер');
    });

    describe('time', () => {
        const numbersUpTo = (size: number): number[] => Array.from({ length: size }, (_, i) => i);
        const article = (size: number): { markup: string; page: string } => {
            const numbers = numbersUpTo(size);
            const inTenth = (i: number, text: string): string => (i % 10 === 0 ? text : '');
            const item = (i: number): string =>
                `* ((Храм ${i}=храм ${i})) в *городе* {{Метка: 5${i}, 6, закрытые}} на горе`;

            const markup = numbers.map(i => item(i) + inTenth(i, '@5@') + `[[Том ${i}.]]`);
            const items = numbers.map(i => `храм ${i} в городе  на горе${inTenth(i, '\nКолокольня\n')}[${i + 1}]`);
            const notes = numbers.map(i => `[${i + 1}] Том ${i}.`);
            return { markup: markup.join('\n'), page: [...items, ...notes].join('\n') };
        };

        const expectLinear = (join: (size: number) => void, size: number): void => {
            const small = fastestRunMs(() => {
                join(size);
            });
            const large = fastestRunMs(() => {
                join(TIMES_LONGER * size);
            });
            expect(large / small).toBeLessThan(MAX_GROWTH);
        };

        it('should grow about as the article does', () => {
            const articles = new Map([200, 200 * TIMES_LONGER].map(size => [size, article(size)]));
            expectLinear(size => {
                const { markup, page } = articles.get(size) ?? article(size);
                joinPlaces(markup, page);
            }, 200);
        });

        it.each(['((а', '((Карты:', '{{youtube:', '{{Метка:', '#1#', '@1@', '[[', '<nowiki>'])(
            'should grow about as the text does when it is full of %s',
            mark => {
                expectLinear(size => {
                    const text = mark.repeat(size);
                    joinPlaces(text, text);
                }, 2000);
            },
        );

        it('should be given up on when the page is of another text', () => {
            const { markup } = article(1500);
            const other = numbersUpTo(1500)
                .map(i => `${i * 3} чужих ${i} слов, ${i * 7} строк`)
                .join('\n');

            expect(fastestRunMs(() => joinPlaces(markup, other))).toBeLessThan(MAX_GIVE_UP_MS);
            expect(inMarkup(markup, other, 'чужих')).toBeUndefined();
        });
    });
});
