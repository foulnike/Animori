// Список экранов и их подписи — один источник правды. Новый экран = имя здесь, подпись в SCREEN_TITLES, компонент в App.vue; меню — четвёртое, необязательное.

export const SCREEN_NAMES = [
  'home',
  'lists',
  'tier-lists',
  'stats',
  'history',
  'search',
  'media',
  'studio',
  'player',
  'settings',
  'log',
] as const

export type ScreenName = (typeof SCREEN_NAMES)[number]

export type Route = {
  name: ScreenName
  params: Record<string, string>
}

export const DEFAULT_ROUTE: Route = { name: 'home', params: {} }

export type MenuItem = {
  name: ScreenName
  title: string
}

// В меню нет карточек, студий, плеера и журнала — у них свои входы. История рядом со списками: список — планы, история — просмотренное. Подписи от имён раздельны: имя 'lists' в адресе и памяти отбора не меняется.
export const MENU = [
  { name: 'home', title: 'Главная' },
  { name: 'lists', title: 'Моё' },
  { name: 'tier-lists', title: 'Тир-листы' },
  { name: 'stats', title: 'Статистика' },
  { name: 'history', title: 'История' },
  { name: 'search', title: 'Поиск' },
  { name: 'settings', title: 'Настройки' },
] as const satisfies readonly MenuItem[]

/** Глубина экрана: по ней смена получает направление (navDirection). Вкладки вровень, карточка глубже,
 * студия и плеер глубже карточки; журнал глубже вкладок — вход из настроек это шаг внутрь. */
export const SCREEN_DEPTH: Record<ScreenName, number> = {
  home: 0,
  lists: 0,
  'tier-lists': 0,
  stats: 0,
  history: 0,
  search: 0,
  settings: 0,
  log: 1,
  media: 1,
  studio: 2,
  player: 2,
}

export const SCREEN_TITLES: Record<ScreenName, string> = {
  home: 'Главная',
  lists: 'Моё',
  'tier-lists': 'Тир-листы',
  stats: 'Статистика',
  history: 'История',
  search: 'Поиск',
  media: 'Аниме',
  studio: 'Студия',
  player: 'Просмотр',
  settings: 'Настройки',
  log: 'Журнал отладки',
}
