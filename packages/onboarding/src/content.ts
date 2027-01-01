import type { Component } from 'vue'
import type { DOCUMENTS } from './legal'

export interface OnboardingAssets {
  windowControls?: Component
  phone?: { pushBackStop: (handler: () => boolean) => () => void }
  television?: {
    documentCodes: Readonly<Record<(typeof DOCUMENTS)[number]['id'], string>>
    repositoryCode: string
    pushBackStop: (handler: () => boolean) => () => void
  }
}

export const SLIDES = [
  {
    kind: 'welcome',
    label: 'Добро пожаловать',
    title: 'Ani',
    accent: 'Mori',
    description:
      'На главной вас ждут свежие серии, подборки по жанрам и лучшие работы любимых студий. Если пока не знаете, с чего начать, AniMori поможет выбрать аниме под настроение.',
  },
  { kind: 'agreement', label: 'Перед началом', title: 'Политика', accent: 'и условия' },
  {
    kind: 'feature',
    scene: 'pick',
    label: 'Подбор аниме',
    title: 'Что посмотреть',
    accent: 'сегодня?',
    description:
      'Есть полчаса на серию или целый вечер на фильм? В быстром подборе достаточно трёх ответов. В расширенном можно выбрать мир, стиль рисовки и даже сравнить постеры.',
  },
  {
    kind: 'feature',
    scene: 'lists',
    label: 'Моё',
    title: 'Ваша',
    accent: 'коллекция',
    description:
      'Заметили интересное аниме? Добавьте его в список «В планах», чтобы вернуться к нему позже. В разделе «Моё» можно отмечать просмотренные серии, ставить оценки и менять статус просмотра.',
  },
  {
    kind: 'feature',
    scene: 'transfer',
    label: 'Импорт',
    title: 'Ведите',
    accent: 'списки',
    description:
      'Уже ведёте список на AniList или Шикимори? Укажите свой ник в настройках AniMori. Для переноса из MyAnimeList загрузите XML-файл со списком. Записи можно объединить с вашей коллекцией.',
  },
  {
    kind: 'feature',
    scene: 'calendar',
    label: 'Выход серий',
    title: 'Ничего не',
    accent: 'пропускайте',
    description:
      'На главной найдите «Выход серий» и выберите день. Нажмите «Мой список», чтобы узнать, когда выйдет следующая серия, или «Популярное», чтобы присмотреть новый сериал.',
  },
  {
    kind: 'feature',
    scene: 'franchise',
    label: 'Франшиза',
    title: 'Разберитесь',
    accent: 'во вселенной',
    description:
      'С чего начать и когда смотреть фильм между сезонами? В карточке аниме откройте «Франшизу». Пройдите по сюжетной линии или переключитесь на порядок выхода, чтобы увидеть все части по годам.',
  },
  {
    kind: 'feature',
    scene: 'player',
    label: 'Просмотр',
    title: 'С того же',
    accent: 'кадра',
    description:
      'Выберите озвучку и запустите серию. Если придётся прерваться, откройте «Недавние серии» на главной. AniMori запомнит, на какой минуте вы остановились.',
  },
  {
    kind: 'feature',
    scene: 'stats',
    label: 'Оценки и тир-листы',
    title: 'Ваша',
    accent: 'статистика',
    description:
      'Узнайте, сколько времени вы провели за просмотром, и сравните свои оценки с оценками зрителей. А в тир-листах расставьте любимые аниме по местам.',
  },
  {
    kind: 'feature',
    scene: 'cloud',
    label: 'Резервная копия',
    title: 'Всё на',
    accent: 'месте',
    description:
      'Перед переустановкой или сменой устройства сохраните копию списка на Яндекс Диске. На новом устройстве откройте настройки AniMori и восстановите коллекцию из этой копии.',
  },
  {
    kind: 'finish',
    label: 'Всё готово',
    title: 'Приятного',
    accent: 'просмотра',
    description:
      'Вспомните аниме, которое хочется посмотреть ещё раз. Найдите его в поиске и откройте страницу студии. Возможно, там вас уже ждёт следующий любимый сериал.',
  },
] as const
type Slide = (typeof SLIDES)[number]
export type Scene = Extract<Slide, { kind: 'feature' }>['scene'] | Exclude<Slide['kind'], 'feature'>

export const REPOSITORY = 'https://github.com/foulnike/Animori'
