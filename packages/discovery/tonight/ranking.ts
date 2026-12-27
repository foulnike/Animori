export interface Candidate {
  id: number
  name: string
  cover: string
  year: number | null
  episodes: number | null
  movie: boolean
  status: string
  score: number | null
  statusInList: string | null
  traits: string[]
  weights: Record<string, number>
  duration: number | null
  related: number[]
  prerequisites: number[]
  recommendedBy?: number[]
  malId: number | null
  titles: string[]
}
export type Answers = Record<number, number[]>
export type Pair = [Candidate, Candidate]
export const questions: [string, string, number?][] = [
  [
    'Чего хочется сегодня?',
    'Расслабиться|Посмеяться|Погрустить|Влюбиться|Адреналина|Поломать голову|Испугаться|Оказаться в другом мире|Вдохновиться',
    3,
  ],
  [
    'Какой мир ближе?',
    'Современность|Магия и фэнтези|Далёкое будущее|Космос|Прошлое|Постапокалипсис|Другая реальность',
    2,
  ],
  [
    'Что в центре истории?',
    'Отношения|Взросление героя|Путешествия|Расследования и интриги|Сражения|Повседневная жизнь|Философия|Спорт',
    2,
  ],
  ['Насколько серьёзная история?', 'Беззаботная|Лёгкая|Сбалансированная|Серьёзная|Мрачная'],
  ['В каком темпе?', 'Неспешно|Размеренно|Динамично|Без передышки'],
  ['Какая рисовка ближе?', 'До 2000-х|Нулевые|2010-е|2020-е|Экспериментальная', 2],
  ['Сколько времени есть?', 'Один фильм|До 13 серий|14–26 серий|27 серий и больше'],
  [
    'Чего точно не хочется?',
    'Фансервис|Жестокость и кровь|Романтика|Гаремы|Исекаи|Школа|Меха|Хоррор|Онгоинги',
    9,
  ],
  ['Где искать?', 'В моих планах|Вне моих списков|Среди просмотренных'],
]
export function choices(k: number) {
  return questions[k]?.[1].split('|') ?? []
}

export const moods = [
  'Slice of Life',
  'Comedy',
  'Drama',
  'Romance',
  'Action',
  'Mystery',
  'Horror',
  'Fantasy',
  'Sports',
]
const rules = [
  [
    'Slice of Life|Iyashikei|Cute Girls Doing Cute Things',
    'Comedy|Parody|Slapstick',
    'Drama|Tragedy|Coming of Age',
    'Romance|Love Triangle',
    'Action|Thriller|Super Power',
    'Mystery|Psychological|Detective|Time Manipulation',
    'Horror|Survival|Ghost',
    'Fantasy|Isekai|Adventure',
    'Sports|Coming of Age|Music|Team Sports',
  ],
  [
    'Urban|School|Workplace|Primarily Adult Cast',
    'Magic|Fantasy|Medieval',
    'Sci-Fi|Cyberpunk|Robots',
    'Space|Space Opera',
    'Historical|Samurai',
    'Post-Apocalyptic|Dystopian',
    'Alternate Universe|Isekai|Time Manipulation',
  ],
  [
    'Romance|Family Life|Friendship',
    'Coming of Age|Training',
    'Adventure|Travel|Journey',
    'Mystery|Detective|Conspiracy|Politics',
    'Action|War|Martial Arts',
    'Slice of Life|Iyashikei',
    'Philosophy|Psychological|Denpa',
    'Sports|Team Sports',
  ],
  [
    'Comedy|Slapstick|Parody',
    'Slice of Life|Romance|Iyashikei',
    'Adventure|Fantasy|Coming of Age',
    'Drama|Psychological|War',
    'Horror|Tragedy|Gore|Dystopian',
  ],
  [
    'Iyashikei|Slice of Life|Rural',
    'Drama|Romance|Mystery',
    'Adventure|Sports|Action',
    'Thriller|Survival|Martial Arts|Battle Royale',
  ],
]
const avoid = [
  'Ecchi|Fanservice|Nudity|Hentai',
  'Gore|Blood|Body Horror|Torture|Violence|Graphic Violence',
  'Romance|Love Triangle|Romantic Subtext',
  'Harem|Female Harem|Male Harem|Mixed Gender Harem',
  'Isekai|Reverse Isekai',
  'School|School Club|High School',
  'Mecha|Real Robot|Super Robot',
  'Horror|Body Horror|Cosmic Horror',
]
function has(t: Candidate, pattern: string) {
  return pattern.split('|').some((x) => t.traits.includes(x))
}
export function eligible(t: Candidate, a: Answers) {
  return (
    t.statusInList !== 'DROPPED' &&
    (a[8]?.includes(2) || !['COMPLETED', 'REPEATING'].includes(t.statusInList ?? '')) &&
    !!t.cover &&
    ['FINISHED', 'RELEASING'].includes(t.status) &&
    !a[7]?.some((i) => (i === 8 ? t.status !== 'FINISHED' : has(t, avoid[i] ?? '')))
  )
}
// Слабая метка не даёт бонуса, но учитывается в явных исключениях.
function strength(t: Candidate, pattern: string) {
  let best = 0
  for (const name of pattern.split('|')) {
    if (t.traits.includes(name)) best = Math.max(best, t.weights[name] ?? 1)
  }
  return best
}
function fits(t: Candidate, k: number, i: number) {
  if (k === 5)
    return i === 4
      ? strength(
          t,
          'Experimental|Avant Garde|Surreal Comedy|Denpa|Rotoscoping|Mixed Media|No Dialogue',
        ) >= 0.55
      : t.year !== null && i === (t.year < 2000 ? 0 : t.year < 2010 ? 1 : t.year < 2020 ? 2 : 3)
  if (k === 6)
    return t.movie
      ? i === 0
      : !!t.episodes && i === (t.episodes <= 13 ? 1 : t.episodes <= 26 ? 2 : 3)
  if (k === 8)
    return i === 1 ? !t.statusInList : t.statusInList === (i === 0 ? 'PLANNING' : 'COMPLETED')
  return strength(t, rules[k]?.[i] ?? '') >= 0.55
}
function similarity(t: Candidate, u: Candidate) {
  if (t.id === u.id) return 1
  let shared = 0,
    total = 0
  for (const name of new Set([...t.traits, ...u.traits])) {
    const x = t.weights[name] ?? 0,
      y = u.weights[name] ?? 0
    shared += Math.min(x, y)
    total += Math.max(x, y)
  }
  return shared / Math.max(1, total)
}
// 20 пунктов AniList весят как одно совпадение по настроению.
// Без оценки даём небольшой минус, не приравнивая новинку к нулевому рейтингу.
function ratingPoints(score: number | null) {
  if (score === null) return -1.5
  return Math.max(-7, Math.min(5, (score - 70) / (score < 70 ? 2 : 4)))
}
// Транзитивные связи сохраняем даже через общий сезон за пределами выборки.
function families(pool: Candidate[]) {
  const roots = new Map<number, number>()
  function root(id: number): number {
    const next = roots.get(id)
    if (next === undefined || next === id) return id
    const first = root(next)
    roots.set(id, first)
    return first
  }
  for (const t of pool) {
    for (const id of t.related) {
      const x = root(t.id),
        y = root(id)
      if (x !== y) roots.set(Math.max(x, y), Math.min(x, y))
    }
  }
  return root
}
export function rank(pool: Candidate[], a: Answers, pairs: Pair[] = [], votes: number[] = []) {
  const family = families(pool)
  const used = new Set(pairs.flat().map((t) => family(t.id)))
  const sorted = pool
    .filter((t) => !used.has(family(t.id)) && eligible(t, a))
    .map((t) => {
      let points = ratingPoints(t.score),
        missed = 0
      const reasons: string[] = []
      for (const k of [0, 1, 2, 3, 4, 5, 6, 8]) {
        for (const i of a[k] ?? []) {
          if (fits(t, k, i)) {
            const weight = k <= 4 ? strength(t, rules[k]?.[i] ?? '') : 1
            points += weight * ([5, 7, 5, 2, 3, 4, 1, 1, 2][k] ?? 0)
            reasons.push(choices(k)[i] ?? '')
          } else if (k === 6 || k === 8) missed += k === 8 ? 2 : 1
        }
      }
      // Если настроение и мир заданы, потеря обоих не должна компенсироваться мелкими совпадениями.
      const themes = [0, 1, 2].filter((k) => a[k]?.length)
      if (themes.length > 1 && !themes.some((k) => a[k]!.some((i) => fits(t, k, i)))) points -= 5
      if (t.movie && t.duration !== null && t.duration < 60) points -= t.duration < 40 ? 10 : 5
      const continuation =
        t.prerequisites.length > 0 &&
        t.statusInList !== 'COMPLETED' &&
        t.statusInList !== 'REPEATING' &&
        t.statusInList !== 'CURRENT'
      let recommended = false
      let visual = 0
      pairs.forEach((pair, j) => {
        const vote = votes[j]
        if (vote === undefined || vote < 0) return
        pair.forEach((u, i) => {
          const weight = similarity(t, u)
          visual += weight * (vote === i ? 7 : vote === 2 ? 4 : vote === 3 ? -5 : -2)
          if ((vote === i || vote === 2) && t.recommendedBy?.includes(u.id)) {
            visual += recommended ? 0.5 : 2.5
            recommended = true
          }
        })
      })
      points += 4 * Math.tanh(visual / 4)
      if (recommended) reasons.unshift('По выбору постеров')
      return { t, points, missed, reasons, continuation }
    })
    .sort(
      (a, b) =>
        Number(a.continuation) - Number(b.continuation) ||
        a.missed - b.missed ||
        b.points - a.points ||
        (b.t.score ?? 0) - (a.t.score ?? 0),
    )
  return sorted.filter(({ t }) => {
    const key = family(t.id)
    if (used.has(key)) return false
    used.add(key)
    return true
  })
}
export function makePairs(pool: Candidate[], a: Answers) {
  // Сначала оставляем лучшие совпадения для выдачи, в том числе при узком фильтре.
  const list = rank(pool, a).slice(12)
  const pairs: Pair[] = []
  while (list.length >= 2 && pairs.length < 4) {
    const first = list.shift()!
    const value = (n: typeof first) => n.points - 5 * similarity(first.t, n.t) - 10 * n.missed
    const other = list.slice(0, 5).sort((a, b) => value(b) - value(a))[0]!
    list.splice(list.indexOf(other), 1)
    pairs.push(pairs.length % 2 ? [other.t, first.t] : [first.t, other.t])
  }
  return pairs
}
