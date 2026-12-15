<script setup lang="ts">
// Окошко персонажа или автора: русское докидывается фоном из person-title.ts и media-title.ts. Слой окошка подменяет человека ссылкой из описания, поэтому загрузка висит и на смене свойства.
import { computed, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'

import {
  fetchCharacterCard,
  fetchStaffCard,
  fetchStaffCharacters,
  type CharacterCard,
  type PersonTarget,
  type StaffCard,
} from '@/api/anilist-person'
import { fetchStaffWorks, type StaffWork } from '@/api/anilist-staff-works'
import { keepAllowed } from '@/core/adult'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import { personLinks, type PersonLink } from '@/core/person-links'
import {
  askRussianPersonFull,
  getRussianPerson,
  peekRussianPerson,
  type RussianPerson,
} from '@/core/person-title'
import {
  personCardFacts,
  selectPersonBiography,
  splitPersonDescription,
} from '@/core/person-summary'
import { settings } from '@/core/settings'
import { Logger } from '@/utils/logger'

import { genderWord, langWord, occupationWord } from '../labels'
import { openDescriptionLink } from '../rich-open'
import { navigate } from '../router'
import { holdDialog } from '../dialog-focus'

import PersonSummary from './PersonSummary.vue'
import RichText from './RichText.vue'
import SakuraBloom from './SakuraBloom.vue'
import TileMark from './TileMark.vue'

const props = defineProps<{ start: PersonTarget }>()
const emit = defineEmits<{ (e: 'close'): void }>()

/** Длина описания, после которой оно складывается под кнопку. */
const DESC_LIMIT = 600

/** По скольку работ спрашиваем названия за раз: полка редко длиннее пачки. */
const WORK_CHUNK = 10

/** Сэйю из карточки персонажа. */
type VoiceActor = NonNullable<CharacterCard['media']>['edges'][number]['voiceActors'][number]
type Tab = 'desc' | 'works' | 'characters' | 'voices'
const TAB_WORDS: Record<Tab, string> = {
  desc: 'Описание',
  works: 'Работы',
  characters: 'Персонажи',
  voices: 'Голоса',
}

/** Кто показан сейчас: из окна персонажа можно шагнуть в карточку сэйю. */
const current = ref<PersonTarget>(props.start)

/** Цепочка «персонаж → сэйю» для кнопки «Назад» внутри окна. */
const history: PersonTarget[] = []

/** Глубина цепочки реактивно: шаблон читает только её. */
const depth = ref(0)

const charCard = ref<CharacterCard | null>(null)
const staffCard = ref<StaffCard | null>(null)
const anilistCard = computed(() => charCard.value ?? staffCard.value)
const anilistDescription = computed(() => splitPersonDescription(anilistCard.value?.description))
const summary = computed(() => {
  const card = anilistCard.value
  if (!card) return []
  const fields = personCardFacts(card, {
    gender: genderWord,
    occupation: occupationWord,
    language: langWord,
  })
  return [...fields, ...anilistDescription.value.facts]
})
const busy = ref(true)
const expanded = ref(false)
const tab = ref<Tab>('desc')

/** Карточка не доехала даже с повтором: прежде это выглядело как «карточки нет», лечила перезагрузка. */
const cardFailed = ref(false)

/** Русский источник спрошен, ответа нет: чужое описание не показывается, иначе текст меняется на глазах. */
const ruWait = ref(false)

/** Русский источник не ответил: повтор возможен кнопкой. */
const ruFailed = ref(false)

/** Главные работы автора: полка постеров под описанием. */
const works = ref<StaffWork[]>([])

/** Русские названия работ по номерам тайтлов: подставляются по готовности. */
const ruWorks = shallowReactive(new Map<number, string>())

/** Коробка окна: при переходе к сэйю её прокрутка возвращается наверх. */
const box = ref<HTMLElement | null>(null)

/** Русская карточка человека: имя и описание. */
const ruPerson = ref<RussianPerson | null>(null)

/** Русские имена сэйю по их номерам: подставляются по готовности. */
const ruVoices = shallowReactive(new Map<number, string>())

/** Окно на экране: закрытое окно очередь не продолжает. */
let alive = true

/** Номер показа: ответ на прежнего человека приходит уже не к месту. */
let run = 0

/** Разрешён ли русский проход для этого человека настройками. */
function translateAllowed(): boolean {
  return current.value.kind === 'character' ? settings.translateCharacters : settings.translateStaff
}

/** Описание из загруженных данных: русское важнее английского.
 *  Пока русский источник не ответил, чужой текст скрыт — иначе он подменится русским на глазах. */
const biography = computed(() =>
  ruWait.value
    ? null
    : selectPersonBiography(ruPerson.value?.description, anilistDescription.value.description),
)

/** Длинное ли описание. Резать по символам нельзя — в тексте разметка, рез попадал в середину тега;
 *  длина лишь признак, что описание надо сложить по высоте. */
function longDesc(): boolean {
  return (biography.value?.text.length ?? 0) > DESC_LIMIT
}

/** Ссылка на карточку AniList: своя страница из ответа, а запасная — из самой плитки. */
function anilistUrl(): string | null {
  const card = current.value.kind === 'character' ? charCard.value : staffCard.value
  return card?.siteUrl ?? current.value.siteUrl
}

/** Хвост под описанием: адреса, а не названия — на ПК ссылка должна быть ссылкой. */
const descLinks = computed<PersonLink[]>(() =>
  personLinks({
    kind: current.value.kind,
    siteUrl: anilistUrl(),
    shikiId: ruPerson.value?.shikiId ?? null,
    fromShiki: biography.value?.fromShiki ?? false,
  }),
)

/** Видимые работы: отбор 18+ живёт на слое показа, а не в запросе. */
function shownWorks(): readonly StaffWork[] {
  return keepAllowed(
    works.value,
    (work) => work.isAdult,
    (work) => (work.regulated ? [{ name: 'regulated', rank: 100 }] : null),
  )
}

/** Название работы: русское, когда фон уже добыл, иначе как пришло. */
function workName(work: StaffWork): string {
  return ruWorks.get(work.mediaId) ?? work.name
}

function staffCharacters(): StaffCard['characters'] {
  return current.value.kind === 'staff' ? (staffCard.value?.characters ?? []) : []
}

function characterName(item: StaffCard['characters'][number]): string {
  return item.node.name.full
}

function characterWork(item: StaffCard['characters'][number]): string {
  const media = item.media[0]
  return media?.title.romaji ?? media?.title.english ?? ''
}

function shownTabs(): Tab[] {
  const out: Tab[] = []
  if (current.value.kind === 'staff' || biography.value) out.push('desc')
  if (current.value.kind === 'staff') {
    if (staffCharacters().length > 0) out.push('characters')
    if (shownWorks().length > 0) out.push('works')
  }
  if (current.value.kind === 'character' && voiceActors().length > 0) out.push('voices')
  return out
}

function shownTab(): Tab {
  const tabs = shownTabs()
  return tabs.includes(tab.value) ? tab.value : (tabs[0] ?? 'desc')
}

function fullName(): string {
  const card = current.value.kind === 'character' ? charCard.value : staffCard.value
  return card?.name.full ?? current.value.name
}

function nativeName(): string | null {
  const card = current.value.kind === 'character' ? charCard.value : staffCard.value
  return card?.name.native ?? current.value.native ?? null
}

function altNames(): string[] {
  const card = current.value.kind === 'character' ? charCard.value : staffCard.value
  return card?.name.alternative?.filter((n) => n.trim() !== '') ?? []
}

function largeImage(): string | null {
  const card = current.value.kind === 'character' ? charCard.value : staffCard.value
  return card?.image?.large ?? current.value.image ?? null
}

/** Сэйю без повторов: один человек — одна строка, сколько бы аниме ни было. */
function voiceActors(): VoiceActor[] {
  const edges = charCard.value?.media?.edges
  if (!edges) return []
  const seen = new Set<number>()
  const out: VoiceActor[] = []
  for (const edge of edges) {
    const va =
      edge.voiceActors.find((v) => v.language?.toLowerCase() === 'japanese') ?? edge.voiceActors[0]
    if (!va || seen.has(va.id)) continue
    seen.add(va.id)
    out.push(va)
  }
  return out.slice(0, 6)
}

/** Имя сэйю: русское, когда фон уже добыл. */
function vaName(va: VoiceActor): string {
  return ruVoices.get(va.id) ?? va.name.full
}

/** Переход на карточку работы: окно закрывается, иначе оно заслонит карточку. */
function openWork(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
  emit('close')
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return
  // Escape идёт на шаг назад по цепочке, а окно закрывает только в корне.
  if (depth.value > 0) goBackPerson()
  else emit('close')
}

/** Русские названия работ: у AniList тайтлы только латиницей.
 *  Сначала подставляется известное без сети, дальше — пачки: поодиночке они сожгли бы темп шикимори. */
async function beginWorkNames(mine: number, list: readonly StaffWork[]): Promise<void> {
  const ids = list.map((work) => work.mediaId)

  for (const id of ids) {
    const known = peekRussianName(id)
    if (known) ruWorks.set(id, known)
  }

  for (let from = 0; from < ids.length; from += WORK_CHUNK) {
    if (!alive || mine !== run) return

    const chunk = ids.slice(from, from + WORK_CHUNK)
    await prefetchRussianNames(chunk)
    if (!alive || mine !== run) return

    for (const id of chunk) {
      const found = peekRussianName(id)
      if (found) ruWorks.set(id, found)
    }
  }
}

/** Русские имя и описание докидываются по готовности; гарды тёзок нет: пара имя + кандзи точна и так.
 *  Главному лицу спрашивается полная карточка: имя из списка ролей добирает описание одним запросом. */
async function beginRussian(mine: number, target: PersonTarget): Promise<void> {
  if (translateAllowed()) {
    // Ответ раскладывается по двум признакам: карточку можно показать и при недоезде (имя могло остаться от списка ролей), а «ждать больше нечего» и «надо повторить» — разные вещи.
    const answer = await askRussianPersonFull(target.kind, target)
    if (!alive || mine !== run) return

    ruWait.value = false
    ruFailed.value = answer.state === 'fail'
    // Карточка при недоезде бывает частичной: имя есть, описания нет. Такой ответ не подменяет полный, добытый раньше.
    if (answer.person && !(ruPerson.value && !ruPerson.value.partial)) {
      ruPerson.value = answer.person
    }
  }

  if (settings.translateStaff) {
    for (const va of voiceActors()) {
      if (!alive || mine !== run) return
      const found = await getRussianPerson('staff', {
        personId: va.id,
        name: va.name.full,
        native: va.name.native,
        image: va.image?.large ?? va.image?.medium ?? null,
        siteUrl: va.siteUrl,
      })
      if (!alive || mine !== run) return
      if (found) ruVoices.set(va.id, found.russian)
    }
  }
}

/** Показ человека: сброс прошлого, карточка с сервера, русский проход фоном. */
async function load(target: PersonTarget): Promise<void> {
  const mine = ++run
  current.value = target
  charCard.value = null
  staffCard.value = null
  works.value = []
  ruWorks.clear()
  ruVoices.clear()
  expanded.value = false
  tab.value = 'desc'
  busy.value = true
  cardFailed.value = false
  ruFailed.value = false
  // Ждать ли русского: вопрос уйдёт сразу, но при выключенном переводе ждать нечего, и описание показывается как пришло.
  ruWait.value = translateAllowed()
  box.value?.scrollTo({ top: 0 })

  // Известное с прошлого показа подставляется сразу, сеть не ждётся.
  ruPerson.value = translateAllowed() ? peekRussianPerson(target.kind, target.personId) : null

  if (target.kind === 'character') {
    const ask = await fetchCharacterCard(target.personId)
    if (!alive || mine !== run) return
    charCard.value = ask.card
    cardFailed.value = ask.state === 'fail'
  } else {
    // Полка работ идёт своим доходом: карточка её не ждёт, а без работ она живая.
    void fetchStaffWorks(target.personId)
      .then((list) => {
        if (!alive || mine !== run) return
        works.value = list

        // Названия догоняют полку: постеры видны сразу, имена меняются по ходу.
        void beginWorkNames(mine, list).catch((e) => {
          Logger('WARN', 'Карточка персоны: русские названия работ не доехали', e)
        })
      })
      .catch((e) => {
        Logger('WARN', 'Карточка персоны: работы не загрузились', e)
      })

    const ask = await fetchStaffCard(target.personId)
    if (!alive || mine !== run) return
    staffCard.value = ask.card
    if (staffCard.value && staffCard.value.characters.length === 0) {
      try {
        staffCard.value.characters = await fetchStaffCharacters(staffCard.value.name.full)
      } catch (e) {
        Logger('WARN', 'Карточка персоны: персонажи сэйю не доехали', e)
      }
    }
    cardFailed.value = ask.state === 'fail'
  }
  if (!alive || mine !== run) return
  busy.value = false

  void beginRussian(mine, target).catch((e) => {
    // Недоезд русского описания — не повод держать окно в ожидании: разблокируем здесь, иначе пустая полоса висела бы до закрытия окна.
    if (!alive || mine !== run) return
    ruWait.value = false
    ruFailed.value = true
    Logger('WARN', 'Карточка персоны: русское описание не доехало', e)
  })
}

/** Повтор всего показа: и карточки с сервера, и русского прохода. */
function retry(): void {
  void load(current.value).catch((e) => {
    Logger('WARN', 'Карточка персоны: повтор не удался', e)
  })
}

/** Переход к сэйю в том же окне: второй слой затемнения не нужен. */
function openVoice(va: VoiceActor): void {
  history.push(current.value)
  depth.value = history.length
  void load({
    kind: 'staff',
    personId: va.id,
    name: va.name.full,
    native: va.name.native,
    image: va.image?.large ?? va.image?.medium ?? null,
    siteUrl: va.siteUrl,
  })
}

function openCharacter(item: StaffCard['characters'][number]): void {
  history.push(current.value)
  depth.value = history.length
  void load({
    kind: 'character',
    personId: item.node.id,
    name: item.node.name.full,
    native: item.node.name.native,
    image: item.node.image?.large ?? item.node.image?.medium ?? null,
    siteUrl: item.node.siteUrl,
  })
}

/** Шаг назад по цепочке «персонаж → сэйю». */
function goBackPerson(): void {
  const prev = history.pop()
  depth.value = history.length
  if (prev) void load(prev)
}

/** Слой окошка подменил человека ссылкой из описания: прежний уходит в ту же цепочку,
 *  что и переход к сэйю, — «Назад» и Escape работают одинаково. */
watch(
  () => props.start,
  (next) => {
    const now = current.value
    if (next.kind === now.kind && next.personId === now.personId) return

    history.push(now)
    depth.value = history.length
    void load(next).catch((e) => {
      Logger('WARN', 'Карточка персоны: загрузка не удалась', e)
    })
  },
)

/** Корень окна и снятие ловушки фокуса. */
const root = ref<HTMLElement | null>(null)
let unhold: (() => void) | null = null

onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (root.value !== null) unhold = holdDialog(root.value)
  void load(props.start).catch((e) => {
    Logger('WARN', 'Карточка персоны: загрузка не удалась', e)
  })
})

onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('keydown', onKey)
  unhold?.()
  unhold = null
})
</script>

<template>
  <div
    ref="root"
    class="am-card-window am-person-window"
    role="dialog"
    aria-modal="true"
    :aria-label="current.kind === 'character' ? 'Персонаж' : 'Автор'"
    @click.self="emit('close')"
  >
    <div class="am-card-window__panel">
      <header class="am-card-window__bar">
        <span class="am-ps-kind">{{ current.kind === 'character' ? 'Персонаж' : 'Автор' }}</span>
        <div class="am-ps-acts">
          <button
            v-if="depth > 0"
            v-tip="'Шаг назад'"
            class="am-card-window__icon am-ps-back"
            type="button"
            aria-label="Назад"
            @click="goBackPerson"
          >
            <TileMark name="chevron" />
          </button>
          <button class="am-ps-close" type="button" aria-label="Закрыть" @click="emit('close')">
            <SakuraBloom />
            <TileMark name="close" />
          </button>
        </div>
      </header>

      <div ref="box" class="am-card-window__body am-ps-body">
        <div class="am-ps-top">
          <div class="am-ps-portrait">
            <img
              v-if="largeImage()"
              class="am-poster am-ps-portrait__img"
              :src="largeImage()!"
              alt=""
              decoding="async"
            />
            <span
              v-else
              class="am-poster am-ps-portrait__img am-ps-portrait__img--empty"
              aria-hidden="true"
            >
              {{ fullName().slice(0, 1) }}
            </span>
          </div>

          <div class="am-ps-names">
            <h2 class="am-card-window__title am-ps-names__full">{{ fullName() }}</h2>
            <p v-if="ruPerson" class="am-ps-names__russian">{{ ruPerson.russian }}</p>
            <p v-if="nativeName()" class="am-ps-names__native">{{ nativeName() }}</p>
            <p v-if="altNames().length" class="am-ps-names__alt">
              {{ altNames().join(' · ') }}
            </p>
          </div>
        </div>

        <PersonSummary
          v-if="summary.length"
          :key="current.kind + ':' + current.personId"
          :facts="summary"
          @inside="emit('close')"
        />

        <!-- Скелетон -->
        <template v-if="busy">
          <span class="am-skeleton am-ps-skel" />
          <span class="am-skeleton am-ps-skel" />
          <span class="am-skeleton am-ps-skel am-ps-skel--short" />
        </template>

        <!-- Описание -->
        <template v-else>
          <!-- Недоезд говорится прямо и лечится кнопкой: молчаливый постер
               заставлял перезагружать всё окно. -->
          <div v-if="cardFailed || (ruFailed && !biography)" class="am-ps-fail">
            <p class="am-ps-fail__word">
              {{ cardFailed ? 'Не удалось загрузить карточку' : 'Не удалось загрузить описание' }}
            </p>
            <button class="am-btn am-btn--ghost am-ps-action" type="button" @click="retry">
              Повторить
            </button>
          </div>

          <div v-if="!busy && shownTabs().length > 1" class="am-ps-tabs" role="tablist">
            <button
              v-for="one in shownTabs()"
              :key="one"
              class="am-ps-tab"
              :class="{ 'am-ps-tab--on': shownTab() === one }"
              type="button"
              role="tab"
              :aria-selected="shownTab() === one"
              @click="tab = one"
            >
              {{ TAB_WORDS[one] }}
            </button>
          </div>

          <template v-if="ruWait && shownTab() === 'desc'">
            <span class="am-skeleton am-ps-skel" />
            <span class="am-skeleton am-ps-skel am-ps-skel--short" />
          </template>
          <p v-if="shownTab() === 'desc' && biography && !biography.fromShiki" class="am-ps-lang">
            Описание AniList
          </p>
          <p
            v-else-if="
              !busy && !ruWait && !cardFailed && !ruFailed && !biography && shownTab() === 'desc'
            "
            class="am-ps-lang"
          >
            Описание отсутствует
          </p>
          <div
            v-if="shownTab() === 'desc' && biography"
            class="am-ps-desc"
            :class="{ 'am-ps-desc--fold': longDesc() && !expanded }"
          >
            <!-- Ссылка на тайтл закрывает окно (иначе карточка откроется за ним незамеченной),
                 а ссылка на человека — нет: окно уже показывает нового. -->
            <RichText :blocks="biography.blocks" @inside="emit('close')" />
          </div>
          <button
            v-if="shownTab() === 'desc' && longDesc() && !expanded"
            class="am-btn am-btn--ghost am-ps-wide am-ps-action"
            type="button"
            @click="expanded = true"
          >
            Показать полностью
          </button>

          <!-- Откуда взят текст и где лежит сама карточка. Без хвоста текст выглядит нашим,
               а по источнику это не так: описание и имя приходят с Шикимори. -->
          <p v-if="shownTab() === 'desc' && descLinks.length > 0" class="am-ps-tail">
            <template v-for="(link, at) in descLinks" :key="link.key">
              <span v-if="at > 0" class="am-ps-tail__dot" aria-hidden="true">·</span>
              <a
                v-tip="link.hint"
                class="am-ps-tail__link"
                :href="link.url"
                @click.prevent="openDescriptionLink(link.url)"
                >{{ link.text }}</a
              >
            </template>
          </p>

          <!-- Работы (только для авторов): полка постеров с переходом внутрь -->
          <template
            v-if="shownTab() === 'works' && current.kind === 'staff' && shownWorks().length"
          >
            <div class="am-rail am-ps-works">
              <button
                v-for="work in shownWorks()"
                :key="work.mediaId"
                v-tip="work.role ? `${workName(work)} · ${work.role}` : workName(work)"
                class="am-ps-work"
                type="button"
                @click="openWork(work.mediaId)"
              >
                <img
                  v-if="work.cover"
                  class="am-poster am-ps-work__art"
                  :src="work.cover"
                  :alt="workName(work)"
                  loading="lazy"
                  decoding="async"
                />
                <span
                  v-else
                  class="am-poster am-ps-work__art am-ps-work__art--empty"
                  aria-hidden="true"
                >
                  {{ workName(work).slice(0, 1) }}
                </span>
                <span class="am-ps-work__name">{{ workName(work) }}</span>
                <span v-if="work.year" class="am-ps-work__year">{{ work.year }}</span>
              </button>
            </div>
          </template>

          <div v-else-if="shownTab() === 'characters'" class="am-ps-voices">
            <button
              v-for="item in staffCharacters()"
              :key="item.node.id"
              class="am-ps-va"
              type="button"
              @click="openCharacter(item)"
            >
              <img
                v-if="item.node.image?.medium || item.node.image?.large"
                class="am-ps-va__art"
                :src="item.node.image?.medium ?? item.node.image?.large ?? undefined"
                :alt="characterName(item)"
              />
              <span v-else class="am-ps-va__art am-ps-va__art--empty" aria-hidden="true">{{
                characterName(item).slice(0, 1)
              }}</span>
              <span class="am-ps-va__name">{{ characterName(item) }}</span>
              <small v-if="characterWork(item)" class="am-ps-va__role">{{
                characterWork(item)
              }}</small>
            </button>
          </div>

          <!-- Сэйю (только для персонажей): строка кликабельна, окно то же -->
          <template
            v-if="shownTab() === 'voices' && current.kind === 'character' && voiceActors().length"
          >
            <div class="am-ps-voices">
              <button
                v-for="va in voiceActors()"
                :key="va.id"
                v-tip="`Карточка: ${vaName(va)}`"
                class="am-ps-va"
                type="button"
                @click="openVoice(va)"
              >
                <img
                  v-if="va.image?.medium || va.image?.large"
                  class="am-ps-va__art"
                  :src="(va.image.medium ?? va.image.large)!"
                  :alt="va.name.full"
                  loading="lazy"
                  decoding="async"
                />
                <span v-else class="am-ps-va__art am-ps-va__art--empty" aria-hidden="true">
                  {{ va.name.full.slice(0, 1) }}
                </span>
                <span class="am-ps-va__name">{{ vaName(va) }}</span>
                <!-- Стрелка нарисована, а не набрана знаком → из шрифта:
                     глиф шёл тоньше интерфейса и висел в строке без своего места. -->
                <span class="am-ps-va__go" aria-hidden="true">
                  <svg class="am-ps-va__chev" viewBox="0 0 16 16">
                    <path d="M6.1 3.3 10.8 8l-4.7 4.7" />
                  </svg>
                </span>
              </button>
            </div>
          </template>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.am-ps-lang {
  margin: 0;
  color: var(--am-dim);
  font-size: 12px;
}

.am-person-window {
  z-index: 30;
}

.am-ps-kind {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--am-dim);
  text-transform: uppercase;
}

.am-ps-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.am-ps-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-block-end: 8px;
  border-block-end: 1px solid var(--am-line-soft);
}

.am-ps-tab {
  min-height: 34px;
  padding: 4px 11px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-dim);
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--am-window-radius);
}

.am-ps-tab:hover,
.am-ps-tab:focus-visible {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-ps-tab--on {
  color: var(--am-text);
  background: rgb(var(--am-accent-rgb) / 0.16);
  border-color: rgb(var(--am-accent-rgb) / 0.55);
}

/* Управление окном одной группой в правом углу шапки:
   отдельной строкой «Назад» ел высоту и уводил взгляд от имени. */
.am-ps-acts {
  display: flex;
  flex: none;
  gap: 8px;
  align-items: center;
  margin-left: auto;
}

.am-ps-close {
  --am-bloom-deep: var(--am-bloom-base);
  --am-bloom-petal: color-mix(in srgb, var(--am-sakura) 30%, var(--am-bloom-base));

  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  color: var(--am-dim);
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: 50%;
}

.am-ps-close :deep(.am-tile-mark) {
  position: relative;
  color: inherit;
}

.am-ps-close:is(:hover, :focus-visible) {
  color: var(--am-text);
}

.am-ps-back :deep(.am-tile-mark) {
  rotate: 180deg;
}

/* Шапка */
.am-ps-top {
  display: flex;
  gap: clamp(14px, 1.6vw, 22px);
  align-items: center;
}

.am-ps-portrait {
  flex: none;
}

.am-ps-portrait__img {
  display: block;
  width: clamp(74px, 7vw, 112px);
  background: var(--am-fill-2);
}

.am-ps-portrait__img--empty {
  display: grid;
  place-items: center;
  font-size: 32px;
  color: var(--am-faint);
}

.am-ps-names {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding-top: 2px;
  overflow-wrap: anywhere;
}

/* У параграфов браузерные маргины, зазор держит только gap раскладки. */
.am-ps-names p {
  margin: 0;
}

.am-ps-names__full {
  font-size: clamp(20px, 2.45vw, 36px);
}

/* Русское имя читается первым по смыслу, поэтому ярче оригинала. */
.am-ps-names__russian {
  font-size: 14px;
  font-weight: 600;
  color: var(--am-accent);
}

.am-ps-names__native {
  font-size: 14px;
  color: var(--am-dim);
}

.am-ps-names__alt {
  font-size: 13px;
  color: var(--am-faint);
}

/* Хвост под описанием: откуда текст и где сама карточка. Тем же приёмом, что и под
   описанием аниме, — бледная справка, подчёркивание появляется под мышью. */
.am-ps-tail {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--am-faint);
}

.am-ps-tail__link {
  color: var(--am-dim);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition:
    color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-ps-tail__link:hover,
.am-ps-tail__link:focus-visible {
  color: var(--am-accent);
  border-bottom-color: currentcolor;
}

.am-ps-tail__dot {
  margin: 0 7px;
}

.am-ps-desc {
  flex: none;
  margin: 0;
  font-size: 14px;
  line-height: 1.65;
  color: var(--am-text);
}

.am-ps-action,
.am-ps-body :deep(.am-person-summary__toggle) {
  border-radius: var(--am-window-radius);
}

.am-ps-body :deep(.am-person-summary) {
  border-radius: var(--am-window-radius);
}

.am-ps-body :deep(.am-person-summary__facts) {
  margin-top: 6px;
}

/* Длинное описание складывается по высоте, а не режется по символам: рез размеченного текста ломал теги.
   Хвост гаснет маской — видно, что текст продолжается. */
.am-ps-desc--fold {
  max-height: 230px;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(180deg, #000 68%, transparent);
  mask-image: linear-gradient(180deg, #000 68%, transparent);
}

.am-ps-wide {
  align-self: flex-start;
}

/* Подзаголовки тела: Голоса, Работы */
.am-ps-sub {
  display: flex;
  gap: 9px;
  align-items: center;
  margin: 6px 0 0;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  color: var(--am-faint);
  text-transform: uppercase;
}

.am-ps-sub::before {
  flex: 0 0 auto;
  width: 3px;
  height: 12px;
  content: '';
  background: linear-gradient(180deg, var(--am-accent), var(--am-accent-2));
  border-radius: var(--am-r-cap);
}

/* Полка работ: прокрутка общая (.am-rail), а шаг колонки свой — колонки --am-tile вдвое шире постера,
   и остаток колонки становился пустотой, заметной на широком окне. */
.am-ps-works {
  --am-ps-art: 104px;

  grid-auto-columns: var(--am-ps-art);
  gap: 12px;
  padding-bottom: 4px;
}

.am-ps-work {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
}

.am-ps-work__art {
  display: block;
  width: 100%;
  background: var(--am-fill-2);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-ps-work__art--empty {
  display: grid;
  place-items: center;
  font-size: 26px;
  color: var(--am-faint);
}

.am-ps-work:hover .am-ps-work__art,
.am-ps-work:focus-visible .am-ps-work__art {
  transform: translateY(-2px);
}

/* Имя в две строки: одной не хватало почти ни одному тайтлу, а третья
   ломала ровный ряд постеров. */
.am-ps-work__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.am-ps-work__year {
  font-size: 11px;
  color: var(--am-faint);
}

.am-ps-voices {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: 8px;
}

.am-ps-va {
  display: flex;
  gap: 11px;
  align-items: center;
  width: 100%;
  min-width: 0;
  padding: 7px 8px 7px 12px;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-window-radius);
  transition:
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease),
    transform var(--am-fast) var(--am-ease);
}

.am-ps-va:hover,
.am-ps-va:focus-visible {
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
  transform: translateY(-1px);
}

.am-ps-va:hover .am-ps-va__name {
  color: var(--am-accent);
}

.am-ps-va__art {
  flex: none;
  width: 40px;
  height: 40px;
  object-fit: cover;
  background: var(--am-fill-2);
  border-radius: 4px;
}

.am-ps-va__art--empty {
  display: grid;
  place-items: center;
  font-size: 16px;
  color: var(--am-faint);
}

.am-ps-va__name {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--am-fast) var(--am-ease);
}

.am-ps-va__role {
  margin-left: auto;
  overflow: hidden;
  font-size: 11px;
  color: var(--am-faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-ps-va__go {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-left: auto;
  color: var(--am-faint);
  border-radius: 4px;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    transform var(--am-fast) var(--am-ease);
}

.am-ps-va:hover .am-ps-va__go,
.am-ps-va:focus-visible .am-ps-va__go {
  color: var(--am-accent);
  background: var(--am-accent-soft);
  transform: translateX(3px);
}

/* Шеврон линиями: толщина и скругление концов не зависят от шрифта. */
.am-ps-va__chev {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Скелетон */
.am-ps-skel {
  display: block;
  height: 16px;
  border-radius: var(--am-r-s);
}

.am-ps-skel--short {
  width: 60%;
}

/* Недоезд карточки или русского описания: строка и кнопка повтора. Рамки нет — окно и так на стекле,
   а лишняя граница делала бы из служебной строки отдельную плитку. */
.am-ps-fail {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0 2px;
}

.am-ps-fail__word {
  margin: 0;
  font-size: 13px;
  color: var(--am-dim);
}

@media (max-width: 620px) {
  /* На узком окне постер работы чуть мельче: четырёх колонок по 104
     в тело окна уже не влезало, и полка открывалась полупостером. */
  .am-ps-works {
    --am-ps-art: 92px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-ps-work:hover .am-ps-work__art,
  .am-ps-work:focus-visible .am-ps-work__art,
  .am-ps-va:hover,
  .am-ps-va:focus-visible,
  .am-ps-va:hover .am-ps-va__go,
  .am-ps-va:focus-visible .am-ps-va__go {
    transform: none;
  }
}
</style>
