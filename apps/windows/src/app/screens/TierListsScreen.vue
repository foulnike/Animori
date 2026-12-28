<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUpdate,
  onMounted,
  onUpdated,
  ref,
  shallowRef,
  watch,
} from 'vue'

import { appearance } from '../appearance'
import ActionDialog from '../components/ActionDialog.vue'
import HomeRail from '../components/HomeRail.vue'
import ListSearch from '../components/ListSearch.vue'
import PickBox from '../components/PickBox.vue'
import TierColorPicker from '../components/TierColorPicker.vue'
import TierPoster from '../components/TierPoster.vue'
import TileMark from '../components/TileMark.vue'
import { useTierCharacters } from './tier-characters'
import { useTierDrag } from './tier-drag'
import {
  appendToTierTable,
  moveTier,
  placeTierTitle,
  TIER_TABLE,
  tierLists,
  type TierDestination,
  type TierItem,
  type TierListKind,
  type TierRow,
} from './tier-lists'
import { useTierTitles } from './tier-titles'
import type { TierReport, TierReportPoster, TierReportRow } from './tier-report'

const TierExportDialog = defineAsyncComponent(() => import('./TierExportDialog.vue'))
const { state, ready, loadFailed, saveFailed } = tierLists
const kindNames = { anime: 'Аниме', character: 'Персонажи' } satisfies Record<TierListKind, string>
const lists = computed(() =>
  state.value.lists.map(({ id, name, kind = 'anime' }) => ({
    key: id,
    title: name,
    detail: kindNames[kind],
  })),
)
const active = computed(
  () => state.value.lists.find(({ id }) => id === state.value.activeId) ?? state.value.lists[0],
)
const animePool = useTierTitles(active)
const characterPool = useTierCharacters(active, animePool.allowed)
const { source, query, term, search } = animePool
const { anime: characterAnime } = characterPool
const listKind = computed(() => active.value?.kind ?? 'anime')
const browsingAnime = computed(() => listKind.value === 'character' && !characterAnime.value)
const currentPool = computed(() => (characterAnime.value ? characterPool : animePool))
const shelf = computed(() => currentPool.value.shelf.value)
const busy = computed(() => currentPool.value.busy.value)
const failed = computed(() => currentPool.value.failed.value)
const more = computed(() => currentPool.value.more.value)
const collecting = computed(() => currentPool.value.collecting.value)
const canCollect = computed(() => !browsingAnime.value && currentPool.value.canCollect.value)
const selected = shallowRef<TierItem>()
const bulkFailed = ref(false)
const status = ref('')
const statusNote = computed(
  () =>
    status.value ||
    (selected.value ? 'Выбор уровня или стола' : 'Постер можно перетащить или выбрать нажатием'),
)
const tones = [
  ['#6d51d2', '#b49bff'],
  ['#2a60ce', '#75b8ff'],
  ['#0d784e', '#55dca0'],
  ['#856013', '#ffd074'],
  ['#b63642', '#ff8995'],
  ['#04757a', '#5ee1db'],
  ['#a33b78', '#f398cf'],
  ['#a54f16', '#ffab6d'],
  ['#58627a', '#adb9d0'],
] as const

function tierColor(tone: number, custom?: string): string {
  return custom ?? (tones[tone] ?? tones[0])[appearance.value === 'light' ? 0 : 1]
}
function allowed(item: TierItem): boolean {
  return animePool.allowed(item.kind === 'character' ? item.anime : item)
}

function describe(item: TierItem) {
  if (item.kind !== 'character') return animePool.describe(item)
  return { title: characterPool.displayName(item), cover: item.cover }
}

function visibleRows(tiers: TierRow[] = []) {
  return tiers.map((tier) => ({ ...tier, visible: tier.titles.filter(allowed) }))
}

const rows = computed(() => visibleRows(active.value?.tiers))
const total = computed(() => rows.value.reduce((sum, tier) => sum + tier.visible.length, 0))
const tableTitles = computed(() => (active.value?.table ?? []).filter(allowed))
const exportOpen = ref(false)
const exportRankPaint = shallowRef(new Map<string, NonNullable<TierReportRow['paint']>>())

function exportPoster(item: TierItem): TierReportPoster {
  return { ...describe(item), fallbackCover: item.cover }
}

const exportReport = computed<TierReport>(() => ({
  title: active.value?.name ?? '',
  kind: active.value?.kind ?? 'anime',
  rows: rows.value.map((row) => ({
    label: row.label,
    name: row.name,
    color: tierColor(row.tone, row.color),
    paint: exportRankPaint.value.get(row.id),
    posters: row.visible.map(exportPoster),
  })),
}))

function openExport(): void {
  const paint = new Map<string, NonNullable<TierReportRow['paint']>>()
  const sample = document.createElement('canvas')
  sample.width = 1
  sample.height = 1
  const context = sample.getContext('2d', { willReadFrequently: true })

  if (context && root.value) {
    const ranks = root.value.querySelectorAll<HTMLElement>('[data-tier-drop] .am-tier-lists__rank')
    for (const rank of ranks) {
      const id = rank.closest<HTMLElement>('[data-tier-drop]')?.dataset.tierDrop
      if (id === undefined) continue
      const css = getComputedStyle(rank)
      const caption = rank.querySelector('span')
      paint.set(id, {
        background: sampleRankColor(context, css.backgroundColor),
        label: sampleRankColor(context, css.color),
        caption: sampleRankColor(context, caption ? getComputedStyle(caption).color : css.color),
      })
    }
  }

  exportRankPaint.value = paint
  exportOpen.value = true
}

function sampleRankColor(context: CanvasRenderingContext2D, color: string): string {
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const rgb = context.getImageData(0, 0, 1, 1).data.slice(0, 3)
  return '#' + Array.from(rgb, (value) => value.toString(16).padStart(2, '0')).join('')
}

const selectionRow = computed(() =>
  rows.value.find((row) => row.visible.some(({ id }) => id === selected.value?.id)),
)
const selectedOnTable = computed(() =>
  tableTitles.value.some(({ id }) => id === selected.value?.id),
)
const selectionTitles = computed(() =>
  selectedOnTable.value ? tableTitles.value : (selectionRow.value?.visible ?? []),
)
const selectedIndex = computed(() =>
  selectionTitles.value.findIndex(({ id }) => id === selected.value?.id),
)

type Dialog = 'new' | 'rename' | 'tier' | 'add-tier' | 'delete-tier' | 'delete-list'
const dialog = ref<Dialog | null>(null)
const editKind = ref<TierListKind>('anime')
const editId = ref('')
const editName = ref('')
const editLabel = ref('')
const editTone = ref(0)
const editColor = ref<string>()
const draftColor = computed({
  get: () => tierColor(editTone.value, editColor.value),
  set: (value: string) => {
    editColor.value = value
  },
})
const formError = ref('')
const editIndex = computed(
  () => active.value?.tiers.findIndex(({ id }) => id === editId.value) ?? -1,
)
const editRow = computed(() => active.value?.tiers[editIndex.value])
const editingTier = computed(() => dialog.value === 'tier' || dialog.value === 'add-tier')
const deleting = computed(() => dialog.value === 'delete-tier' || dialog.value === 'delete-list')
const dialogTitle = computed(() => {
  if (!dialog.value) return ''
  return {
    new: 'Новый тир-лист',
    rename: 'Название тир-листа',
    tier: 'Настройки уровня',
    'add-tier': 'Новый уровень',
    'delete-tier': 'Удалить уровень',
    'delete-list': 'Удалить тир-лист',
  }[dialog.value]
})

const root = ref<HTMLElement | null>(null)
let scrollBeforeUpdate = 0

onBeforeUpdate(() => {
  const page = root.value
  if (!page) return
  scrollBeforeUpdate = window.scrollY
  // Loading can replace the shelf with a short message and clamp the document scroll.
  if ((busy.value || collecting.value) && scrollBeforeUpdate > 0) {
    const minHeight = Math.ceil(window.innerHeight - page.getBoundingClientRect().top)
    page.style.minBlockSize = `${minHeight}px`
  }
})

onUpdated(() => {
  if (!busy.value && !collecting.value) root.value?.style.removeProperty('min-block-size')
  if (Math.abs(window.scrollY - scrollBeforeUpdate) > 1) {
    window.scrollTo({ top: scrollBeforeUpdate, behavior: 'instant' })
  }
})

const { dragged, target, startDrag, stopDrag, resetClick, guardClick } = useTierDrag(
  root,
  (item, { zone, anchor, after = false }) => {
    if (item.kind === 'tier') {
      if (typeof zone === 'string') placeRow(item.id, zone, after)
      return
    }
    place(item.title, zone, anchor, after)
  },
)
const draggedTitle = computed(() => (dragged.value?.kind === 'title' ? dragged.value.title : null))
const draggedRowId = computed(() => (dragged.value?.kind === 'tier' ? dragged.value.id : null))
const previewList = computed(() => {
  const list = active.value
  const destination = target.value
  if (!list || !destination) return list
  const { zone, anchor, after = false } = destination
  if (draggedRowId.value && typeof zone === 'string') {
    return moveTier(list, draggedRowId.value, zone, after)
  }
  return draggedTitle.value ? placeTierTitle(list, draggedTitle.value, zone, anchor, after) : list
})
const boardRows = computed(() => visibleRows(previewList.value?.tiers))
const tablePosters = computed(() =>
  previewList.value === active.value
    ? tableTitles.value
    : (previewList.value?.table ?? []).filter(allowed),
)
const shelfEnd = ref<HTMLElement | null>(null)
const shelfBack = ref<HTMLButtonElement | null>(null)
const shelfKey = computed(() =>
  JSON.stringify([active.value?.id, source.value, term.value, characterAnime.value?.id]),
)
let animeShelfScroll = 0

function loadMore(): void {
  currentPool.value.loadMore()
}

function retry(): void {
  if (characterAnime.value) characterPool.loadMore()
  else animePool.retry()
}

watch(
  [shelfEnd, () => shelf.value.length],
  ([end], _old, onCleanup) => {
    const rail = end?.parentElement
    if (!rail || !end) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (end.isConnected && entries.some(({ isIntersecting }) => isIntersecting)) loadMore()
      },
      { root: rail, rootMargin: '0px 240px 0px 0px' },
    )
    observer.observe(end)
    onCleanup(() => observer.disconnect())
  },
  { flush: 'post' },
)

function choose(title?: TierItem): void {
  status.value = ''
  selected.value = selected.value?.id === title?.id ? undefined : title
}

function clickShelfPoster(item: TierItem): void {
  if (!browsingAnime.value || item.kind === 'character') {
    choose(item)
    return
  }
  animeShelfScroll = root.value?.querySelector('.am-tier-lists__shelf ul')?.scrollLeft ?? 0
  dismissSelection()
  characterPool.open(item)
  void nextTick(() => shelfBack.value?.focus({ preventScroll: true }))
}

function backToAnime(): void {
  const id = characterAnime.value?.id
  dismissSelection()
  characterPool.close()
  void nextTick(() => {
    const rail = root.value?.querySelector('.am-tier-lists__shelf ul')
    if (rail) rail.scrollLeft = animeShelfScroll
    rail?.querySelector<HTMLElement>(`[data-tier-title="${id}"]`)?.focus({ preventScroll: true })
  })
}

function dismissSelection(): void {
  stopDrag()
  choose()
}

async function addAllToTable(): Promise<void> {
  const id = active.value?.id
  const selectedSource = source.value
  const searchTerm = term.value
  const anime = characterAnime.value
  if (!id || !canCollect.value) return

  bulkFailed.value = false
  const titles = await (anime ? characterPool.collect() : animePool.collectTitles())
  const list = active.value
  if (
    !list ||
    id !== list.id ||
    selectedSource !== source.value ||
    searchTerm !== term.value ||
    anime !== characterAnime.value
  )
    return
  if (!titles) {
    bulkFailed.value = failed.value
    return
  }

  const next = appendToTierTable(list, titles)
  if (next === list) return
  dismissSelection()
  tierLists.replace(next)
  status.value = `На стол добавлено ${(next.table?.length ?? 0) - (list.table?.length ?? 0)}`
}

function place(
  title: TierItem,
  destination: TierDestination,
  anchor?: number,
  after = false,
): void {
  const list = active.value
  if (!list || !allowed(title)) return
  const next = placeTierTitle(
    list,
    title.kind === 'character' ? title : { ...title, title: describe(title).title },
    destination,
    anchor,
    after,
  )
  if (next === list) return
  tierLists.replace(next)
  selected.value = undefined
  if (destination === TIER_TABLE) status.value = 'На сортировочном столе'
  else if (destination === null) status.value = 'Возвращено в пул'
  else status.value = `Добавлено в ${list.tiers.find(({ id }) => id === destination)?.label}`
}

function stepSelected(direction: -1 | 1): void {
  const destination = selectedOnTable.value ? TIER_TABLE : selectionRow.value?.id
  const title = selected.value
  const list = active.value
  const anchor = selectionTitles.value[selectedIndex.value + direction]
  if (destination === undefined || !title || !list || !anchor) return
  tierLists.replace(placeTierTitle(list, title, destination, anchor.id, direction > 0))
}

function clickTier(tier: TierRow): void {
  if (selected.value) place(selected.value, tier.id)
  else openDialog('tier', tier)
}

function openDialog(kind: Dialog, tier?: TierRow): void {
  if (kind === 'new') editKind.value = 'anime'
  editName.value = kind === 'rename' ? (active.value?.name ?? '') : (tier?.name ?? '')
  editLabel.value = tier?.label ?? ''
  editTone.value = tier
    ? tones[tier.tone]
      ? tier.tone
      : 0
    : (active.value?.tiers.length ?? 0) % tones.length
  editColor.value = tier?.color
  editId.value = tier?.id ?? ''
  formError.value = ''
  dialog.value = kind
}

function closeDialog(): void {
  dialog.value = null
}

function saveDialog(): void {
  const list = active.value
  const name = editName.value.trim()
  const label = editLabel.value.trim()
  if (dialog.value === 'new') {
    if (!name) return
    tierLists.create(name, editKind.value)
  } else if (list && dialog.value === 'rename') {
    if (!name) return
    tierLists.replace({ ...list, name })
  } else if (list && dialog.value === 'delete-list') {
    tierLists.remove(list.id)
  } else if (list && dialog.value === 'delete-tier') {
    if (list.tiers.length <= 1) return
    tierLists.replace({ ...list, tiers: list.tiers.filter(({ id }) => id !== editId.value) })
    choose()
  } else if (list && editingTier.value) {
    if (!label) return
    if (
      list.tiers.some(
        (tier) => tier.id !== editId.value && tier.label.toLowerCase() === label.toLowerCase(),
      )
    ) {
      formError.value = 'Уровень с таким обозначением уже есть.'
      return
    }
    const tiers =
      dialog.value === 'tier'
        ? list.tiers.map((tier) =>
            tier.id === editId.value ? { ...tier, name, label, color: editColor.value } : tier,
          )
        : [
            ...list.tiers,
            {
              id: crypto.randomUUID(),
              name,
              label,
              tone: editTone.value,
              color: editColor.value,
              titles: [],
            },
          ]
    tierLists.replace({ ...list, tiers })
  }
  closeDialog()
}

function placeRow(id: string, anchor: string, after: boolean): void {
  const list = active.value
  if (!list) return
  const next = moveTier(list, id, anchor, after)
  if (next === list) return
  tierLists.replace(next)
  status.value = 'Порядок уровней изменён'
}

function stepRow(event: KeyboardEvent, id: string, direction: -1 | 1): void {
  const at = rows.value.findIndex((tier) => tier.id === id)
  const anchor = rows.value[at + direction]
  if (at < 0 || !anchor) return
  const element = event.currentTarget
  placeRow(id, anchor.id, direction > 0)
  if (element instanceof HTMLElement) void nextTick(() => element.focus({ preventScroll: true }))
}

watch(
  () => active.value?.id,
  () => {
    dismissSelection()
    characterPool.close()
  },
)
watch(source, () => {
  choose()
  stopDrag()
})
watch([() => active.value?.id, source, term, characterAnime], () => {
  bulkFailed.value = false
})
watch([rows, tableTitles], () => {
  if (selected.value && !allowed(selected.value)) choose()
})
watch(
  () => !characterAnime.value || animePool.allowed(characterAnime.value),
  (allowed) => {
    if (!allowed) backToAnime()
  },
)
onMounted(() => {
  void tierLists.load()
})
</script>

<template>
  <section
    ref="root"
    class="am-page am-tier-lists"
    :class="{ 'is-dragging': dragged }"
    @pointerdown.capture="resetClick"
    @click.capture="guardClick"
    @keydown.esc="dismissSelection"
  >
    <div v-if="!ready" class="am-tier-lists__empty" :aria-busy="!loadFailed">
      <template v-if="loadFailed">
        <p>Не удалось открыть тир-листы.</p>
        <button type="button" class="am-btn am-btn--soft" @click="tierLists.load()">
          Повторить
        </button>
      </template>
      <p v-else>Загрузка тир-листов…</p>
    </div>
    <template v-else>
      <header class="am-tier-lists__head">
        <div v-if="active" class="am-tier-lists__heading">
          <div class="am-tier-lists__name">
            <h2>{{ active.name }}</h2>
            <button
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__icon"
              v-tip="'Переименовать список'"
              aria-label="Переименовать список"
              @click="openDialog('rename')"
            >
              <TileMark name="pencil" />
            </button>
          </div>
          <span class="am-tier-lists__counter">{{ kindNames[listKind] }} · {{ total }}</span>
        </div>
        <div v-if="active" class="am-tier-lists__actions">
          <PickBox
            v-if="lists.length > 1"
            :model-value="active.id"
            :items="lists"
            label="Текущий тир-лист"
            fit-viewport
            @update:model-value="tierLists.select"
          />
          <button type="button" class="am-btn am-btn--soft" @click="openDialog('new')">
            <TileMark name="plus" /> Новый список
          </button>
          <button type="button" class="am-btn am-btn--ghost" @click="openExport">
            <TileMark name="download" /> Экспорт
          </button>
          <button
            type="button"
            class="am-btn am-btn--ghost am-tier-lists__icon"
            v-tip="'Удалить тир-лист'"
            aria-label="Удалить тир-лист"
            @click="openDialog('delete-list')"
          >
            <TileMark name="trash" />
          </button>
        </div>
      </header>

      <div v-if="saveFailed" class="am-tier-lists__notice">
        <span role="alert">Не удалось сохранить тир-листы.</span>
        <button type="button" class="am-btn am-btn--ghost" @click="tierLists.persist()">
          Повторить
        </button>
      </div>

      <div v-if="active" class="am-tier-lists__layout">
        <section class="am-tier-lists__board" aria-label="Доска тир-листа">
          <div class="am-tier-lists__bar">
            <span class="am-tier-lists__counter" role="status">{{ statusNote }}</span>
            <button type="button" class="am-btn am-btn--ghost" @click="openDialog('add-tier')">
              <TileMark name="plus" /> Уровень
            </button>
          </div>
          <div v-if="selected" class="am-tier-lists__selection">
            <span v-tip="describe(selected).title">{{ describe(selected).title }}</span>
            <button
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__icon"
              :disabled="selectedIndex <= 0"
              v-tip="'Сдвинуть влево'"
              aria-label="Сдвинуть влево"
              @click="stepSelected(-1)"
            >
              <TileMark name="chevron" class="am-tier-lists__left" />
            </button>
            <button
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__icon"
              :disabled="selectedIndex < 0 || selectedIndex >= selectionTitles.length - 1"
              v-tip="'Сдвинуть вправо'"
              aria-label="Сдвинуть вправо"
              @click="stepSelected(1)"
            >
              <TileMark name="chevron" />
            </button>
            <button
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__icon"
              :disabled="selectedIndex < 0"
              v-tip="'Вернуть в пул'"
              aria-label="Вернуть в пул"
              @click="place(selected, null)"
            >
              <TileMark name="undo" />
            </button>
            <button
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__icon"
              v-tip="'Снять выбор'"
              aria-label="Снять выбор"
              @click="choose()"
            >
              <TileMark name="close" />
            </button>
          </div>
          <ol class="am-tier-lists__rows" data-tier-rows>
            <li v-for="tier in boardRows" :key="tier.id" :data-tier-drop="tier.id">
              <div
                class="am-tier-lists__row"
                :class="{ 'is-gap': draggedRowId === tier.id, 'is-custom-tone': tier.color }"
                :style="{ '--tier-tone': tierColor(tier.tone, tier.color) }"
                :data-tier-motion="'row:' + tier.id"
              >
                <button
                  type="button"
                  class="am-tier-lists__rank"
                  v-tip="
                    selected
                      ? `Перенести в ${tier.label}`
                      : 'Настройки уровня · перетаскивание для перестановки'
                  "
                  :aria-label="
                    selected ? `Перенести в ${tier.label}` : `Настроить уровень ${tier.label}`
                  "
                  aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown"
                  @pointerdown="startDrag($event, { kind: 'tier', id: tier.id })"
                  @keydown.shift.up.prevent="stepRow($event, tier.id, -1)"
                  @keydown.shift.down.prevent="stepRow($event, tier.id, 1)"
                  @click="clickTier(tier)"
                >
                  <strong>{{ tier.label }}</strong><span v-if="tier.name">{{ tier.name }}</span>
                </button>
                <div class="am-tier-lists__posters">
                  <div
                    v-for="title in tier.visible"
                    :key="title.id"
                    :data-tier-poster-slot="title.id"
                  >
                    <TierPoster
                      :id="title.id"
                      v-bind="describe(title)"
                      :selected="selected?.id === title.id"
                      :class="{ 'is-gap': draggedTitle?.id === title.id }"
                      :data-tier-motion="'poster:' + title.id"
                      @click="choose(title)"
                      @pointerdown="startDrag($event, { kind: 'title', title })"
                    />
                  </div>
                  <span v-if="!tier.visible.length" class="am-tier-lists__counter">Пусто</span>
                </div>
              </div>
            </li>
          </ol>
        </section>

        <section
          class="am-tier-lists__table"
          :class="{ 'is-destination': target?.zone === TIER_TABLE }"
          aria-labelledby="am-tier-table-title"
          data-tier-table
        >
          <div class="am-tier-lists__table-head">
            <h3 id="am-tier-table-title">
              <TileMark name="layers" /> Сортировочный стол
              <span v-if="tableTitles.length" class="am-tier-lists__counter">
                {{ tableTitles.length }}
              </span>
            </h3>
            <div class="am-tier-lists__table-actions">
              <button
                v-if="selected"
                type="button"
                class="am-btn am-btn--ghost"
                @click="place(selected, selectedOnTable ? null : TIER_TABLE)"
              >
                <TileMark :name="selectedOnTable ? 'undo' : 'plus'" />
                {{ selectedOnTable ? 'Вернуть в пул' : 'На стол' }}
              </button>
              <button
                type="button"
                class="am-btn am-btn--soft"
                :disabled="!canCollect || !!dragged"
                :aria-busy="collecting"
                v-tip="
                  listKind === 'character'
                    ? 'Добавить всех персонажей выбранного аниме'
                    : 'Добавить все тайтлы из текущей выдачи'
                "
                @click="addAllToTable"
              >
                <TileMark :name="collecting ? 'reload' : 'plus'" />
                {{ collecting ? 'Добавляем…' : 'Добавить всё' }}
              </button>
            </div>
          </div>
          <p v-if="bulkFailed" class="am-tier-lists__table-error" role="alert">
            {{
              listKind === 'character'
                ? 'Не удалось загрузить всех персонажей.'
                : 'Не удалось загрузить все тайтлы.'
            }}
            Запрос можно повторить.
          </p>
          <div
            class="am-tier-lists__posters am-tier-lists__table-posters"
            :class="{ 'is-empty': !tablePosters.length }"
          >
            <div v-for="title in tablePosters" :key="title.id" :data-tier-poster-slot="title.id">
              <TierPoster
                :id="title.id"
                v-bind="describe(title)"
                :selected="selected?.id === title.id"
                :class="{ 'is-gap': draggedTitle?.id === title.id }"
                :data-tier-motion="'poster:' + title.id"
                @click="choose(title)"
                @pointerdown="startDrag($event, { kind: 'title', title })"
              />
            </div>
            <p v-if="!tablePosters.length" class="am-tier-lists__counter">
              {{
                listKind === 'anime'
                  ? 'Сюда можно перенести постеры из пула «Тайтлы»'
                  : characterAnime
                    ? 'Сюда можно перенести персонажей'
                    : 'Персонажи открываются по выбору аниме в нижнем пуле'
              }}
            </p>
          </div>
        </section>

        <aside
          class="am-tier-lists__shelf"
          :class="{ 'is-destination': target?.zone === null }"
          :aria-label="characterAnime ? 'Персонажи' : 'Тайтлы'"
          :data-tier-shelf="browsingAnime ? undefined : ''"
        >
          <div v-if="characterAnime" class="am-tier-lists__shelf-head">
            <button
              ref="shelfBack"
              type="button"
              class="am-btn am-btn--ghost am-tier-lists__shelf-back"
              @click="backToAnime"
            >
              <TileMark name="chevron" class="am-tier-lists__left" /> К аниме
            </button>
            <div class="am-tier-lists__cast-heading">
              <h3>Персонажи</h3>
              <span class="am-tier-lists__counter" v-tip="describe(characterAnime).title">
                {{ describe(characterAnime).title }}
              </span>
            </div>
          </div>
          <div v-else class="am-tier-lists__shelf-head">
            <h3>{{ browsingAnime ? 'Выбор аниме' : 'Тайтлы' }}</h3>
            <div v-flow class="am-tier-lists__sources" role="group" aria-label="Источник тайтлов">
              <button type="button" :aria-pressed="source === 'mine'" @click="source = 'mine'">
                Моё
              </button>
              <button
                type="button"
                :aria-pressed="source === 'catalog'"
                @click="source = 'catalog'"
              >
                Каталог
              </button>
            </div>
            <ListSearch v-model="query" label="Найти тайтл" @submit="search" />
          </div>
          <div class="am-tier-lists__shelf-content" :aria-busy="busy">
            <HomeRail
              v-slot="{ cell, endCell }"
              v-if="shelf.length || (more && !busy && !failed)"
              class="am-tier-lists__shelf-rail"
              :label="characterAnime ? 'Пул персонажей' : 'Пул тайтлов'"
              :rows="3"
              :item-count="shelf.length"
              :reset-key="shelfKey"
            >
              <li
                v-for="(title, index) in shelf"
                :key="title.id"
                class="am-tier-lists__shelf-card"
                :style="cell(index)"
              >
                <TierPoster
                  :id="title.id"
                  v-bind="describe(title)"
                  :selected="!browsingAnime && selected?.id === title.id"
                  :browse="browsingAnime"
                  :class="{ 'is-origin': !browsingAnime && draggedTitle?.id === title.id }"
                  :data-tier-motion="browsingAnime ? undefined : 'poster:' + title.id"
                  @click="clickShelfPoster(title)"
                  @pointerdown="!browsingAnime && startDrag($event, { kind: 'title', title })"
                />
              </li>
              <li
                v-if="more && !busy && !failed"
                ref="shelfEnd"
                class="am-tier-lists__shelf-end"
                :style="endCell(shelf.length)"
                aria-hidden="true"
              />
            </HomeRail>
            <p v-if="busy" class="am-tier-lists__counter" role="status">Загрузка…</p>
            <div v-else-if="failed" class="am-tier-lists__notice">
              <span role="alert">{{
                characterAnime ? 'Не удалось загрузить персонажей.' : 'Не удалось загрузить тайтлы.'
              }}</span>
              <button type="button" class="am-btn am-btn--ghost" @click="retry">Повторить</button>
            </div>
            <p v-else-if="!shelf.length && !more && characterAnime" class="am-tier-lists__counter">
              {{
                characterPool.characters.value.length
                  ? 'Все персонажи уже распределены.'
                  : 'Персонажи не найдены.'
              }}
            </p>
            <p v-else-if="!shelf.length && !more" class="am-tier-lists__counter">
              {{
                source === 'catalog' && !term
                  ? 'Поиск по названию аниме.'
                  : term
                    ? 'Тайтлы не найдены.'
                    : 'Нет тайтлов для добавления.'
              }}
            </p>
          </div>
        </aside>
      </div>
      <div v-else class="am-tier-lists__empty">
        <TileMark name="layers" />
        <p>Тир-листов пока нет</p>
        <button type="button" class="am-btn am-btn--soft" @click="openDialog('new')">
          <TileMark name="plus" /> Создать тир-лист
        </button>
      </div>
    </template>

    <TierExportDialog
      v-if="exportOpen && active"
      :report="exportReport"
      @close="exportOpen = false"
    />

    <ActionDialog :open="dialog !== null" :title="dialogTitle" compact @close="closeDialog">
      <template v-if="editingTier" #header>
        <header
          class="am-tier-level__head"
          :style="{ '--tier-tone': draftColor }"
          :class="{ 'is-custom-tone': editColor }"
        >
          <div class="am-tier-lists__rank am-tier-level__preview" aria-hidden="true">
            <strong>{{ editLabel.trim() || '…' }}</strong>
            <span v-if="editName.trim()">{{ editName.trim() }}</span>
          </div>
          <div class="am-tier-level__heading">
            <h2>{{ dialogTitle }}</h2>
            <p v-if="active">{{ active.name }}</p>
          </div>
          <button
            type="button"
            class="am-dialog-close"
            aria-label="Закрыть"
            v-tip="'Закрыть'"
            @click="closeDialog"
          ></button>
        </header>
      </template>
      <form id="am-tier-lists-form" class="am-tier-lists__form" @submit.prevent="saveDialog">
        <template v-if="deleting">
          <p v-if="dialog === 'delete-list'">Удалить «{{ active?.name }}»?</p>
          <p v-else>Удалить уровень {{ editRow?.label }}?</p>
        </template>
        <div v-else-if="editingTier" class="am-tier-level__body">
          <div class="am-tier-level__fields">
            <label>
              <span>Обозначение</span>
              <input
                v-model="editLabel"
                class="am-input"
                type="text"
                maxlength="4"
                required
                data-initial-focus
                @input="formError = ''"
              />
            </label>
            <label>
              <span>Подпись уровня</span>
              <input v-model="editName" class="am-input" type="text" maxlength="32" />
            </label>
          </div>
          <p v-if="formError" class="am-tier-lists__form-error" role="alert">{{ formError }}</p>
          <TierColorPicker v-model="draftColor" />
          <div class="am-tier-level__footer">
            <div v-if="dialog === 'tier'" class="am-tier-lists__tier-actions">
              <button
                type="button"
                class="am-btn am-btn--ghost am-tier-lists__icon am-tier-level__delete"
                :disabled="(active?.tiers.length ?? 0) <= 1"
                aria-label="Удалить уровень"
                v-tip="'Удалить уровень'"
                @click="dialog = 'delete-tier'"
              >
                <TileMark name="trash" />
              </button>
            </div>
            <div class="am-tier-level__actions">
              <button type="button" class="am-btn am-btn--ghost" @click="closeDialog">
                Отмена
              </button>
              <button type="submit" class="am-btn am-btn--soft">Готово</button>
            </div>
          </div>
        </div>
        <template v-else>
          <label>
            <span>Название</span>
            <input
              v-model="editName"
              class="am-input"
              type="text"
              maxlength="56"
              required
              data-initial-focus
            />
          </label>
          <fieldset v-if="dialog === 'new'" class="am-tier-lists__kind">
            <legend>Тип тир-листа</legend>
            <label v-for="(label, kind) in kindNames" :key="kind">
              <input v-model="editKind" type="radio" name="tier-list-kind" :value="kind" />
              <span>{{ label }}</span>
            </label>
          </fieldset>
        </template>
      </form>
      <template v-if="!editingTier" #actions>
        <button type="button" class="am-btn am-btn--ghost" @click="closeDialog">Отмена</button>
        <button type="submit" class="am-btn am-btn--soft" form="am-tier-lists-form">
          {{ deleting ? 'Удалить' : 'Готово' }}
        </button>
      </template>
    </ActionDialog>
  </section>
</template>

<style src="./tier-lists-screen.css" scoped></style>
