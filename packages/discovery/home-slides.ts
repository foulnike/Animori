// Порядок задаётся на запуск. Ссылки на источники иллюстраций — в home-art/README.md.
const images = import.meta.glob<string>('./home-art/*.webp', { eager: true, import: 'default' })

const collection = [
  {
    mediaId: 154587,
    title: 'Провожающая в последний путь Фрирен',
    description:
      'Спустя полвека эльфийка Фрирен вновь идёт дорогой, которую когда-то прошла с друзьями.',
    genres: ['Фэнтези', 'Приключения', 'Драма'],
    year: 2023,
    format: 'TV',
    length: '28 серий',
    score: 9.0,
    focus: '47% 46%',
    tint: '#638c92',
    tags: [
      {
        name: 'Asexual',
        rank: 53,
      },
    ],
  },
  {
    mediaId: 120377,
    title: 'Киберпанк: Бегущие по краю',
    description: 'В Найт-Сити даже мечты берут в кредит. Школьник Дэвид примеряет боевой имплант.',
    genres: ['Киберпанк', 'Экшен', 'Драма'],
    year: 2022,
    format: 'ONA',
    length: '10 серий',
    score: 8.5,
    focus: '49% 42%',
    tint: '#187e77',
    tags: [
      {
        name: 'Nudity',
        rank: 71,
      },
      {
        name: 'Age Gap',
        rank: 50,
      },
    ],
  },
  {
    mediaId: 21519,
    title: 'Твоё имя',
    description:
      'Она живёт в горах, он в Токио. Иногда по утрам они просыпаются в теле друг друга.',
    genres: ['Романтика', 'Фантастика'],
    year: 2016,
    format: 'MOVIE',
    length: '107 мин',
    score: 8.6,
    focus: '75% 48%',
    tint: '#8060a5',
    tags: [
      {
        name: 'Gender Bending',
        rank: 70,
      },
    ],
  },
  {
    mediaId: 1535,
    title: 'Тетрадь смерти',
    description:
      'Лайт находит тетрадь, способную убить любого, чьё имя в неё впишут. За дело берётся детектив L.',
    genres: ['Триллер', 'Детектив', 'Мистика'],
    year: 2006,
    format: 'TV',
    length: '37 серий',
    score: 8.4,
    focus: '50% 42%',
    tint: '#834050',
    tags: [],
  },
  {
    mediaId: 20464,
    title: 'Волейбол!!',
    description: 'Хината мечтал обыграть своего главного соперника. Теперь они в одной команде.',
    genres: ['Спорт', 'Комедия'],
    year: 2014,
    format: 'TV',
    length: '25 серий',
    score: 8.3,
    focus: '40% 60%',
    tint: '#b55f2a',
    tags: [],
  },
  {
    mediaId: 30,
    title: 'Евангелион нового поколения',
    description:
      'Отец вызывает Синдзи в Токио-3. В подземном ангаре его ждёт гигантский Евангелион.',
    genres: ['Меха', 'Фантастика', 'Драма'],
    year: 1995,
    format: 'TV',
    length: '26 серий',
    score: 8.3,
    focus: '48% 38%',
    tint: '#674c97',
    tags: [
      {
        name: 'Psychosexual',
        rank: 80,
      },
      {
        name: 'Nudity',
        rank: 40,
      },
      {
        name: "Boys' Love",
        rank: 20,
      },
    ],
  },
  {
    mediaId: 21202,
    title: 'Этот замечательный мир!',
    description: 'Богиня разрешает Кадзуме взять в новый мир что угодно. Он выбирает саму богиню.',
    genres: ['Комедия', 'Исекай', 'Фэнтези'],
    year: 2016,
    format: 'TV',
    length: '10 серий',
    score: 7.9,
    focus: '49% 55%',
    tint: '#98622f',
    tags: [
      {
        name: 'Nudity',
        rank: 51,
      },
    ],
  },
  {
    mediaId: 9253,
    title: 'Врата Штейна',
    description:
      'В лаборатории над лавкой старых телевизоров Окабэ пытается отправить сообщение в прошлое.',
    genres: ['Научная фантастика', 'Триллер'],
    year: 2011,
    format: 'TV',
    length: '24 серии',
    score: 8.9,
    focus: '68% 34%',
    tint: '#57787c',
    tags: [
      {
        name: 'Femboy',
        rank: 64,
      },
      {
        name: 'Transgender',
        rank: 56,
      },
      {
        name: 'Gender Bending',
        rank: 47,
      },
      {
        name: 'LGBTQ+ Themes',
        rank: 46,
      },
    ],
  },
  {
    mediaId: 1,
    title: 'Ковбой Бибоп',
    description:
      'Спайк и Джет охотятся за преступниками по всей Солнечной системе. Хватило бы награды на ужин.',
    genres: ['Космический вестерн', 'Экшен'],
    year: 1998,
    format: 'TV',
    length: '26 серий',
    score: 8.6,
    focus: '58% 47%',
    tint: '#945239',
    tags: [
      {
        name: 'Nudity',
        rank: 48,
      },
      {
        name: 'LGBTQ+ Themes',
        rank: 35,
      },
    ],
  },
  {
    mediaId: 199,
    title: 'Унесённые призраками',
    description:
      'За тоннелем Тихиро находит пустой город. С наступлением сумерек его улицы заполняют духи.',
    genres: ['Сказка', 'Приключения'],
    year: 2001,
    format: 'MOVIE',
    length: '125 мин',
    score: 8.6,
    focus: '51% 52%',
    tint: '#853b39',
    tags: [],
  },
]

const reserves: typeof collection = [
  {
    mediaId: 21507,
    title: 'Моб Психо 100',
    description:
      'Моб умеет гнуть ложки силой мысли. А вот заговорить с одноклассницей куда сложнее.',
    genres: ['Комедия', 'Сверхъестественное'],
    year: 2016,
    format: 'TV',
    length: '12 серий',
    score: 8.4,
    focus: '48% 54%',
    tint: '#314484',
    tags: [],
  },
  {
    mediaId: 457,
    title: 'Мастер муси',
    description: 'Странник Гинко видит крошечных существ, которые меняют жизнь целых деревень.',
    genres: ['Мистика', 'Приключения'],
    year: 2005,
    format: 'TV',
    length: '26 серий',
    score: 8.5,
    focus: '43% 53%',
    tint: '#596645',
    tags: [],
  },
  {
    mediaId: 20722,
    title: 'Баракамон',
    description:
      'Каллиграф уезжает на остров в поисках тишины. Местная детвора уже знает его адрес.',
    genres: ['Повседневность', 'Комедия'],
    year: 2014,
    format: 'TV',
    length: '12 серий',
    score: 8.2,
    focus: '50% 45%',
    tint: '#996e35',
    tags: [],
  },
  // Дополнительные замены при вручную сниженных порогах тегов.
  {
    mediaId: 99426,
    title: 'Место за пределами Вселенной',
    description:
      'Четыре школьницы собираются в Антарктиду. У каждой своя причина отправиться так далеко.',
    genres: ['Приключения', 'Драма'],
    year: 2018,
    format: 'TV',
    length: '13 серий',
    score: 8.4,
    focus: '45% 44%',
    tint: '#376794',
    tags: [],
  },
  {
    mediaId: 10165,
    title: 'Мелочи жизни',
    description:
      'В школе Юко всё как обычно. Директор борется с оленем, а у подруги из спины торчит ключ.',
    genres: ['Комедия', 'Повседневность'],
    year: 2011,
    format: 'TV',
    length: '26 серий',
    score: 8.3,
    focus: '53% 46%',
    tint: '#876455',
    tags: [],
  },
  {
    mediaId: 21087,
    title: 'Ванпанчмен',
    description:
      'Сайтама побеждает с одного удара и мечтает о противнике, ради которого придётся попотеть.',
    genres: ['Экшен', 'Комедия'],
    year: 2015,
    format: 'TV',
    length: '12 серий',
    score: 8.2,
    focus: '49% 36%',
    tint: '#962f34',
    tags: [],
  },
  {
    mediaId: 10087,
    title: 'Судьба: Начало',
    description: 'Семь магов призывают героев прошлого ради Грааля, который исполнит одно желание.',
    genres: ['Фэнтези', 'Экшен'],
    year: 2011,
    format: 'TV',
    length: '13 серий',
    score: 8.1,
    focus: '50% 40%',
    tint: '#875937',
    tags: [],
  },
]

function withImages(slide: (typeof collection)[number]) {
  return {
    ...slide,
    image: images[`./home-art/${slide.mediaId}-art.webp`]!,
    poster: images[`./home-art/${slide.mediaId}-cover.webp`]!,
  }
}

export const homeSlides = collection.map(withImages)
export const reserveSlides = reserves.map(withImages)

// Один порядок на весь сеанс, в том числе при повторном входе на главную.
for (let i = homeSlides.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1))
  const item = homeSlides[i]!
  homeSlides[i] = homeSlides[j]!
  homeSlides[j] = item
}
