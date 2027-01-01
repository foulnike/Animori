// Управление пультом: фокус ходит по стрелкам сам — в WebView пространственная навигация отключена. Цель ищется по геометрии, а не по порядку в разметке.

import { parseHash } from './router'
import { hideStaleTip } from './tip'

type Dir = 'left' | 'right' | 'up' | 'down'

const DIRS: Record<string, Dir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

/// Порядок в разметке не важен, поэтому значение `tabindex` не читаем вовсе.
const FOCUSABLE = ['a[href]', 'button', 'input', 'select', 'textarea', '[tabindex]'].join(',')

/// `visibility: hidden` место занимает, а фокус не берёт: не отсечь его — `focus()` молча не сработает и пульт застрянет. `opacity` не проверяем намеренно: полупрозрачный элемент фокус принимает.
function seen(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === 'function') {
    return el.checkVisibility({ checkVisibilityCSS: true })
  }
  return getComputedStyle(el).visibility !== 'hidden'
}

// Координаты действительны только до переноса фокуса и прокрутки.
type Measure = (el: HTMLElement) => DOMRect
function measureStep(): Measure {
  const boxes = new Map<HTMLElement, DOMRect>()
  return (el) => {
    const saved = boxes.get(el)
    if (saved) return saved
    const box = el.getBoundingClientRect()
    boxes.set(el, box)
    return box
  }
}

function candidates(
  scope: ParentNode,
  origin?: HTMLElement,
  measure = measureStep(),
): HTMLElement[] {
  const out: HTMLElement[] = []
  const w = window.innerWidth || 960
  const h = window.innerHeight || 540
  const anchor = origin && measure(origin)

  scope.querySelectorAll<HTMLElement>(FOCUSABLE).forEach(function (el) {
    if (el.hasAttribute('disabled')) return
    if (el.getAttribute('aria-hidden') === 'true') return
    if (el.tabIndex < 0) return
    const box = measure(el)
    if (box.width <= 0 || box.height <= 0) return

    // Дальше двух экранов не смотрим: на главной фокусируемых под сотню, и мерить геометрию каждого на каждое нажатие для телевизора дорого — это заметно в кадре. Двух экранов запаса хватает до хвоста карусели.
    const nearViewport =
      box.bottom >= -h && box.top <= h * 2 && box.right >= -w && box.left <= w * 2
    // Restored focus may precede scroll restoration. Include its neighbours too,
    // so the next arrow continues from that tile rather than restarting the page.
    const nearOrigin =
      anchor !== undefined &&
      box.bottom >= anchor.top - h &&
      box.top <= anchor.bottom + h &&
      box.right >= anchor.left - w &&
      box.left <= anchor.right + w
    if (!nearViewport && !nearOrigin) return

    if (!seen(el)) return
    out.push(el)
  })

  return out
}

// У полок главной фиксированный порядок слева направо. Проверяем кнопки
// своей плитки и ближайшей доступной, в том числе после обновления полки.
function homeCandidates(from: HTMLElement, dir: Dir, measure: Measure): HTMLElement[] | null {
  const home = from.closest('.am-tv-home')
  if (!home) return null
  const collect = (node: Element) => candidates(node, from, measure)
  if (dir === 'left' || dir === 'right') {
    const cell = from.closest('.am-rail[data-am-row] > li')
    if (!cell) return null
    const local = collect(cell)
    const sibling = dir === 'left' ? 'previousElementSibling' : 'nextElementSibling'
    for (let node = cell[sibling]; node; node = node[sibling]) {
      const adjacent = collect(node)
      if (adjacent.length) return local.concat(adjacent)
    }
    const menu = dir === 'left' && document.querySelector('.am-side')
    if (menu) local.push(...collect(menu))
    return local
  }

  // Секции идут в одну колонку. По вертикали достаточно текущей
  // и соседней секции с доступными действиями. Пропускаем скелетоны.
  const section = from.closest('.am-tv-home > *')
  if (!section || section === from) return null
  const local = collect(section)
  const sibling = dir === 'up' ? 'previousElementSibling' : 'nextElementSibling'
  for (let node = section[sibling]; node; node = node[sibling]) {
    if (node.matches(FOCUSABLE)) return null
    const adjacent = collect(node)
    if (adjacent.some((el) => !el.hasAttribute(BESIDE) && !el.hasAttribute(SEED))) {
      return local.concat(adjacent)
    }
  }
  return local
}

/// Ближайший элемент в сторону `dir`. Два прохода: сперва с перекрытием по поперечной оси, затем любой в нужную сторону. `soft` добавляет третий: в окне панель стоит колонкой, верхние её строки узки, крестик
/// с ними не перекрывается.
function nearest(
  from: HTMLElement,
  dir: Dir,
  items: HTMLElement[],
  measure: Measure,
  soft = false,
): HTMLElement | null {
  const f = measure(from)
  const horiz = dir === 'left' || dir === 'right'
  const sign = dir === 'right' || dir === 'down' ? 1 : -1
  const fx = f.left + f.width / 2
  const fy = f.top + f.height / 2
  const fromSide = from.closest('.am-side') !== null

  function walk(strict: boolean, anywhere: boolean): HTMLElement | null {
    let best: HTMLElement | null = null
    let score = Infinity

    for (const el of items) {
      if (el === from) continue
      // Запасная цель в ходьбе не участвует: это контейнер, а не кнопка, его прямоугольник перекрывает всё
      // содержимое окна, и фокус встал бы на прямоугольник без подсветки.
      if (el.hasAttribute(SEED)) continue
      const r = measure(el)
      const along = sign * (horiz ? r.left + r.width / 2 - fx : r.top + r.height / 2 - fy)
      if (along <= 1) continue

      // Поперечное смещение — зазор между отрезками, а не разница центров: разница центров штрафует ширину, и узкий элемент в стороне выигрывает у широкого соседа.
      const across = horiz
        ? Math.max(0, Math.max(r.top, f.top) - Math.min(r.bottom, f.bottom))
        : Math.max(0, Math.max(r.left, f.left) - Math.min(r.right, f.right))
      const overlap = horiz
        ? Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top)
        : Math.min(r.right, f.right) - Math.max(r.left, f.left)

      if (strict) {
        if (overlap <= 0) continue
      } else if (!anywhere && across > along) {
        // Кандидат должен лежать скорее в нужную сторону, чем вбок, иначе с края полки фокус улетает в шапку.
        continue
      }

      // Рельс — отдельная полоса: вход только влево, выход только вправо, иначе фокус утекает в меню. Вверх и
      // вниз внутри рельса работают как обычно: там свои пункты.
      const inSide = el.closest('.am-side') !== null
      if (fromSide !== inSide && dir !== (fromSide ? 'right' : 'left')) continue

      // Кнопка подле цели (метка `data-am-beside`) — спутник крупной соседки: вверх-вниз водят по самим целям.
      if (!horiz && el.hasAttribute(BESIDE)) continue

      // Поперечное смещение штрафуем вдвое: «чуть дальше, но ровно в ряд» лучше, чем «ближе, но в стороне». В последнем проходе вбок идти больше нечем, и зазор только добавляется к пути.
      const value = along + across * (anywhere ? 1 : 2)
      if (value < score) {
        score = value
        best = el
      }
    }

    return best
  }

  // На главной заголовки с действиями и короткие ряды могут быть
  // полностью смещены относительно предыдущей полки.
  if (!horiz && from.closest('.am-tv-home') && !from.closest('[role="dialog"]')) {
    let next: HTMLElement | null = null
    let bestDistance = Infinity
    for (const item of items) {
      if (!item.closest('.am-tv-home') || item.hasAttribute(BESIDE) || item.hasAttribute(SEED))
        continue
      const box = measure(item)
      const gap = dir === 'down' ? box.top - f.bottom : f.top - box.bottom
      if (gap < -1) continue
      const offset = Math.max(0, f.left - box.right, box.left - f.right)
      const distance = gap + Math.min(12, offset / 10)
      if (distance < bestDistance) {
        next = item
        bestDistance = distance
      }
    }
    if (next) return next
  }

  return walk(true, false) ?? walk(false, false) ?? (soft ? walk(false, true) : null)
}

/// Прыжок с полки на рельс встаёт на текущий раздел: по геометрии вставал ближайший по высоте пункт, а он
/// почти всегда соседний, и прыжок влево молча уводил в другой раздел. Раздел помечает класс `am-side__item--on`.
function railActive(items: HTMLElement[]): HTMLElement | null {
  const on = document.querySelector<HTMLElement>('.am-side__item--on')
  if (on === null) return null

  return items.indexOf(on) >= 0 ? on : null
}

/// Крайняя левая цель полки при прыжке вверх-вниз: по геометрии выбирался ближайший по высоте, а он уводил в
/// середину следующей полки. Метку `[data-am-row]` носят и полки, и ряд отбора.
function rowStart(
  from: HTMLElement,
  target: HTMLElement,
  items: HTMLElement[],
  measure: Measure,
): HTMLElement | null {
  const row = target.closest<HTMLElement>(`[${ROW}]`)
  if (row === null) return null
  if (row === from.closest(`[${ROW}]`)) return null

  if (row.closest('.story.android-tv')) {
    const remembered =
      row.querySelector<HTMLElement>('[data-am-resume]') ??
      row.querySelector<HTMLElement>('[aria-current=true], [aria-pressed=true]')
    return remembered ?? row.querySelector<HTMLElement>('button')
  }
  // При входе на ряд логотипов возвращаемся к выбранной студии.
  if (row.classList.contains('am-home-studios__logos')) {
    const selected = row.querySelector<HTMLElement>('button[aria-pressed="true"]')
    if (selected && items.includes(selected)) return selected
  }
  let first: HTMLElement | null = null
  let at = Infinity

  for (const el of items) {
    if (el.closest(`[${ROW}]`) !== row) continue
    // По левому краю, а не по центру: у спутников (крестик витрины) центр смещён иначе, и ближний к центру обошёл бы
    // постера. Саму найденную цель не выбрасываем: сброс на «самый левый из остальных» уводил на второй постер.
    const left = measure(el).left
    if (left < at) {
      at = left
      first = el
    }
  }

  return first
}

/// Верхнее из открытых окон; `null` — открытых окон нет. `offsetParent` не годится (у `position: fixed` он всегда null), а верхнее — последнее в разметке.
function topDialog(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]')
  for (let i = all.length - 1; i >= 0; i--) {
    const node = all[i]
    if (node !== undefined && !node.closest('[inert]') && seen(node)) return node
  }
  return null
}

/// Область поиска — верхнее из открытых окон: из окна фокус не должен уходить на то, что за ним.
function scope(): ParentNode {
  return topDialog() ?? document
}

/// Метка «плита со своей прокруткой»: за длинный текст пульту надо зацепиться, а `div` до фокуса не доходит. Правила «у кого есть overflow, тот и крутится» мало: у поля `scrollWidth` больше.
const SCROLLER = 'data-am-scroll'

/// Запас прокрутки самой плиты в сторону `dir`: ноль — крутить нечего, и стрелка уводит фокус.
function plateRoom(el: HTMLElement, dir: Dir): number {
  const horiz = dir === 'left' || dir === 'right'
  const way = getComputedStyle(el)
  const overflow = horiz ? way.overflowX : way.overflowY
  if (overflow !== 'auto' && overflow !== 'scroll') return 0

  const span = horiz ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight
  if (span <= 1) return 0

  const gone = horiz ? el.scrollLeft : el.scrollTop
  return dir === 'up' || dir === 'left' ? gone : span - gone
}

/// Толкает прокручиваемого родителя в сторону `dir`: у конца ряда фокусу некуда идти. `root` — граница окна: за ней прокрутка экрана, на котором окно открыто, и трогать её нельзя.
function nudge(from: HTMLElement, dir: Dir, root: HTMLElement | null): boolean {
  const horiz = dir === 'left' || dir === 'right'
  const sign = dir === 'right' || dir === 'down' ? 1 : -1

  for (let node = from.parentElement; node; node = node.parentElement) {
    const overflow = horiz ? getComputedStyle(node).overflowX : getComputedStyle(node).overflowY
    if (overflow !== 'auto' && overflow !== 'scroll') {
      if (node === root) break
      continue
    }

    const was = horiz ? node.scrollLeft : node.scrollTop
    const step = (horiz ? node.clientWidth : node.clientHeight) * 0.8
    node.scrollTo({
      left: horiz ? was + sign * step : node.scrollLeft,
      top: horiz ? node.scrollTop : was + sign * step,
      behavior: 'smooth',
    })
    return (horiz ? node.scrollLeft : node.scrollTop) !== was
  }

  // Открытое окно: прокрутка кончилась на его границе, и крутить экран за ним не надо.
  if (root !== null) return false

  const was = horiz ? window.scrollX : window.scrollY
  const step = (horiz ? window.innerWidth : window.innerHeight) * 0.8
  window.scrollTo({
    left: horiz ? was + sign * step : window.scrollX,
    top: horiz ? window.scrollY : was + sign * step,
    behavior: 'smooth',
  })
  return (horiz ? window.scrollX : window.scrollY) !== was
}

/// Пододвигает прокрутку контейнера так, чтобы элемент попал в середину (`center`) или стал виден (`nearest`). Контейнер, которому крутить нечего, не трогаем: например, у горизонтальных полок по вертикали.
function slide(box: HTMLElement, target: HTMLElement, horiz: boolean, center: boolean): void {
  const overflow = horiz ? getComputedStyle(box).overflowX : getComputedStyle(box).overflowY
  // `hidden` обрезает, но не прокручивается: двигать `scrollLeft` у такого контейнера — портить раскладку.
  if (overflow !== 'auto' && overflow !== 'scroll') return

  const more = horiz ? box.scrollWidth - box.clientWidth : box.scrollHeight - box.clientHeight
  if (more <= 1) return

  const from = target.getBoundingClientRect()
  const frame = box.getBoundingClientRect()
  const view = horiz ? box.clientWidth : box.clientHeight
  const size = horiz ? from.width : from.height
  const at = horiz ? from.left - frame.left : from.top - frame.top
  const was = horiz ? box.scrollLeft : box.scrollTop

  let want = was
  // Цель и так вся в кадре — крутить нечего. Без этой проверки центрирование срабатывало на каждом шаге и двигало всю полку целиком: работы в карточке человека поднимались и опускались скопом.
  if (at >= 0 && at + size <= view) return
  if (center) want = was + at - (view - size) / 2
  else if (at < 0) want = was + at
  else if (at + size > view) want = was + at + size - view

  if (Math.abs(want - was) < 1) return

  box.scrollTo({
    left: horiz ? want : box.scrollLeft,
    top: horiz ? box.scrollTop : want,
    behavior: 'smooth',
  })
}

function homeShelf(target: HTMLElement): HTMLElement | null {
  const section = target.closest<HTMLElement>(
    '.am-tv-home > :is(.am-shelf, .am-cal, .am-discovery, .am-ink, .am-home-hero, .am-now)',
  )
  if (!section || target.closest('[role="dialog"]') || section.querySelector(':scope > .am-grid'))
    return null
  return section
}

// Одна вертикальная позиция на полку, даже пока плавная прокрутка ещё идёт.
// После догрузки постеров или изменения размера заново проверяем доступную высоту.
function watchHomeShelf(): () => void {
  let current: HTMLElement | null = null
  let destination = NaN

  function align(): void {
    const target = document.activeElement
    if (!current || !(target instanceof HTMLElement) || !current.contains(target)) return
    const header = document.querySelector<HTMLElement>('.am-body > .am-top')?.offsetHeight ?? 0
    const height = window.innerHeight - header
    const available = height - 24
    const bounds = current.getBoundingClientRect()
    let box = { top: bounds.top, height: bounds.height }
    if (current.classList.contains('am-home-studios')) {
      // Размер списка работ меняется при выборе студии. Логотипы остаются на месте.
      const logos = target.closest('.am-home-studios__logos')
      if (logos) {
        const title = current.querySelector('.am-h2')
        const top = title?.getBoundingClientRect().top ?? bounds.top
        box = { top, height: logos.getBoundingClientRect().bottom - top }
      } else {
        const head = current.querySelector('.am-home-studios__head')
        if (head) {
          const top = head.getBoundingClientRect().top
          box = { top, height: bounds.bottom - top }
        }
      }
    }
    if (box.height > available) {
      const row = target.closest<HTMLElement>(
        '.am-rail, .am-bar, .am-cal__bar, .am-home-tabs, .am-ink__actions',
      )
      box = (row ?? target).getBoundingClientRect()
      if (box.height > available) box = target.getBoundingClientRect()
    }
    const top = Math.max(0, window.scrollY + box.top + (box.height - height) / 2 - header)
    if (Math.abs(destination - top) < 1) return
    destination = top
    window.scrollTo({ top, behavior: restoreFocusPending ? 'instant' : 'smooth' })
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align)
  function onFocus(event: FocusEvent): void {
    const target = event.target
    const section = target instanceof HTMLElement ? homeShelf(target) : null
    if (section !== current) {
      observer?.disconnect()
      current = section
      destination = NaN
      if (section) {
        observer?.observe(section)
        if (section.parentElement) observer?.observe(section.parentElement)
      }
    }
    if (section && target instanceof HTMLElement) {
      align()
      const rail = target.closest<HTMLElement>('.am-rail, .am-home-tabs, .am-ink__actions, .am-seg')
      if (rail) slide(rail, target, true, true)
    }
  }
  document.addEventListener('focusin', onFocus)
  window.addEventListener('resize', align)
  return () => {
    observer?.disconnect()
    document.removeEventListener('focusin', onFocus)
    window.removeEventListener('resize', align)
  }
}

/// Доводит фокус до середины кадра, у списка — до середины плитки. `root` — граница окна. `scrollIntoView` обходит прокручиваемых предков и уводит экран под окном, окно доводим сами.
function bringToFocus(
  target: HTMLElement,
  alongY: boolean,
  root: HTMLElement | null,
  previous: Element | null,
): void {
  // Шапка и кнопки знакомства закреплены. Центрирование кнопки сдвигает фон за границы окна.
  if (target.closest('.am-intro--television')) return
  if (!root && homeShelf(target)) return
  // У всей франшизы одна вертикальная позиция. Повторный scrollIntoView
  // при переходе между рядами перебил бы и незавершённую прокрутку при входе.
  const franchise = !root && target.closest<HTMLElement>('.am-fran')
  if (franchise) {
    if (!franchise.contains(previous)) {
      franchise.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    }
    const row = target.closest<HTMLElement>('.track, .tabs')
    if (row) slide(row, target, true, true)
    return
  }

  const hold = target.closest<HTMLElement>('[data-hold]')

  if (hold !== null) slide(hold, target, !alongY, true)

  const aim = hold ?? target

  if (root !== null) {
    for (let node = aim.parentElement; node; node = node.parentElement) {
      if (node instanceof HTMLElement) {
        slide(node, aim, false, alongY)
        slide(node, aim, true, !alongY)
      }
      if (node === root) break
    }
    return
  }

  aim.scrollIntoView({
    block: alongY ? 'center' : 'nearest',
    inline: alongY ? 'nearest' : 'center',
    behavior: 'smooth',
  })
}

/// Отмечает плитку, выбранную пультом. `:focus-visible` на телевизоре снимается с опозданием, и без метки полка остаётся взъерошенной; снятие метки возвращает плитки в исходное состояние правилом в theme.css.
function markTile(el: HTMLElement): void {
  document.querySelectorAll('.am-tile--key').forEach(function (node) {
    node.classList.remove('am-tile--key')
  })
  el.closest('.am-tile')?.classList.add('am-tile--key')
}

/// Ставит фокус на цель и доводит её до кадра, проверяя, что цель его приняла: `focus()` элемент вправе не принять
/// (у поля свежее соединение ввода, у кнопки перерисованный узел), и без проверки нажатие пропадало молча.
function seat(target: HTMLElement, alongY: boolean, root: HTMLElement | null): void {
  const previous = document.activeElement
  target.focus({ preventScroll: true })
  if (document.activeElement === target) {
    // Фокус доводится до середины кадра по оси перехода, по другой оси остаётся `nearest`: центрировать обе сразу значит сдвигать кадр каждый шаг.
    bringToFocus(target, alongY, root, previous)
    markTile(target)
    return
  }

  window.setTimeout(function () {
    if (document.activeElement !== document.body) return
    if (!target.isConnected || !seen(target)) return

    // Поле перевзводим через снятие фокуса: одного `focus()` мало — WebView не пересматривает уже установленное соединение ввода. Тот же приём, что по Enter.
    target.blur()
    target.focus({ preventScroll: true })
    if (document.activeElement !== target) return

    bringToFocus(target, alongY, root, previous)
    markTile(target)
  }, 0)
}

/// Открыт ли экран просмотра. У плеера свой обход фокуса по зонам (player-input.ts), и два обхода на одно
/// нажатие дают два шага: здесь уступаем плееру.
function inPlayer(): boolean {
  return document.querySelector('.am-play') !== null
}

/// Метка «поле держим закрытым до Enter»: отличает нашу блокировку от настоящего `readonly`.
const HELD = 'data-am-held'

/// Метка «кнопка подле цели»: маленькая кнопка при крупной соседке — правка в строке списка.
const BESIDE = 'data-am-beside'

/// Метка «запасная цель»: на неё сеют, когда в окне больше нечего, но по ней не ходят. Тело окна (`tabindex="0"`) — контейнер: его прямоугольник перекрывает всю панель, и в `nearest()` он
/// выигрывал у соседа.
const SEED = 'data-am-seed'

/// Метка «крайняя цель окна»: крестик в шапке. Первым в разметке он идёт раньше панели, и посев по порядку разметки сажал фокус на выход, а не на действие: человек открывал окно и уходил.
const LAST = 'data-am-last'

/// Метка «первая цель экрана»: на неё садится фокус, когда приложение только что открыли. Ставит её сегодняшний
/// день календаря, а не показанный: возвращать человека туда, где он уже смотрел, — не то же.
const FIRST = 'data-am-first'

/// Метка «блок, в который входят слева»: переход вверх-вниз встаёт на самое левое место блока. Несут и полки,
/// и сетка ленты. Шаг по строкам сетки внутри решает геометрия: `rowStart` молчит внутри одного блока.
const ROW = 'data-am-row'

/// Запасные цели — мимо: ходить по ним нельзя, только сеять, когда больше нечего.
function nonSeed(el: HTMLElement): boolean {
  return !el.hasAttribute(SEED)
}

/// Поле, а не галочка: у `checkbox` и `radio` нашей блокировки быть не должно.
function isText(el: unknown): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true
  // Галочка и переключатель — не поле: `readOnly` на них ни на что не влияет, а блокировка с последующим
  // `blur()`/`focus()` по Enter срывала фокус с тумблера насовсем, и пульт терялся. Список, что в SettingsSheet.
  if (el instanceof HTMLInputElement) return el.type !== 'checkbox' && el.type !== 'radio'
  return false
}

/// Снимает нашу блокировку с поля: метку ставит подведение стрелкой, и без снятия поле осталось бы закрытым.
function releaseHeld(el: HTMLElement): void {
  if (!el.hasAttribute(HELD)) return
  el.removeAttribute(HELD)
  if (isText(el)) el.readOnly = false
}

/// Держит рельс раскрытым, только когда фокус внутри него: `:focus-within` на телевизоре снимается с опозданием. Читаем не последнюю клавишу, а текущий фокус: он уходит и кликом, и сменой экрана, где события о потере нет.
function syncRail(): void {
  railQueued = false
  const side = document.querySelector('.am-side')
  if (!side) return

  const now = document.activeElement
  const inside = now instanceof HTMLElement && now.closest('.am-side') !== null
  side.classList.toggle('am-side--open', inside)
}

/// Отложенный пересчёт: на `focusout` новый владелец фокуса ещё не известен, а при удалении разметки событие не приходит вовсе — тогда выручает следующий такт.
let railQueued = false

type Seed = 'ok' | 'wait' | 'fail'

/// Сколько ждать постер, прежде чем сеять на первый элемент содержимого: плитки приезжают отдельным запросом.
const SEED_TILE_WAIT = 2500

let seedSince = 0

/** С какой цели начинать обход содержимого экрана. Общая на весь посев: пустой фокус встречается и
 * по такту  сторожа, и по первому нажатию, а цели у этих путей обязаны совпадать — иначе фокус метался бы между ними. */
function pageStart(items: HTMLElement[]): HTMLElement | null {
  // На странице годится только содержимое: рельс идёт в разметке первым, и сев на него, посев вернул бы ровно то, от чего мы лечим. Внутри окна наоборот — его содержимое лежит вне `.am-view`.
  const page = items.filter(function (el) {
    return el.closest('.am-view') !== null
  })

  // Помеченный экраном первый элемент — ответ на «что выходит сегодня». Приоритет выше постера: открывают
  // ради календаря, постер витрины — это уже прокрутка вниз. Помечает только Главная (сегодняшний день).
  const first = page.find(function (el) {
    return el.hasAttribute(FIRST)
  })

  // Постер предпочтительнее: с трёх метров нужен крупный видимый выбор, а не мелкий переключатель над полкой. Плита мозаики настроек тоже годится: её цель уже на месте, и без этой строки вход держал бы
  // фокус пустым.
  const tile =
    page.find(function (el) {
      return el.closest('.am-tile') !== null || el.closest('.am-door') !== null
    }) ?? null

  return first ?? tile ?? (page.length > 0 ? (page[0] ?? null) : null)
}

/// Ставит фокус на первый элемент содержимого: пока фокус ни на ком, стрелки ведёт оболочка. `wait` (сеять некуда)
/// и `fail` (цель была, но фокус не приняла) различать нужно: пульт подключается до createApp().
function seedDpad(): Seed {
  const area = scope()
  const items = candidates(area)
  if (items.length === 0) return 'wait'

  const inPage = pageStart(items)
  if (inPage === null) return 'wait'

  // Постеры приезжают позже экрана: ждём их, но не бесконечно — на экране без плиток ждать нечего. Помеченного первого ожидание не касается: полоса дней рисуется сразу, и ждать её нельзя.
  const settled =
    inPage.hasAttribute(FIRST) ||
    inPage.closest('.am-tile') !== null ||
    inPage.closest('.am-door') !== null
  if (!settled && area === document) {
    if (seedSince === 0) seedSince = Date.now()
    if (Date.now() - seedSince < SEED_TILE_WAIT) return 'wait'
  }

  // В окне первыми в разметке идут крестик шапки и контейнер-тело: и то и другое предлагает не работу, а выход,
  // причём у контейнера даже подсветки нет. Сначала берём содержимое панели, и только когда в ней пусто.
  const real = items.filter(function (el) {
    return !el.hasAttribute(LAST) && nonSeed(el)
  })
  const target = inPage ?? (area === document ? null : (real[0] ?? items[0] ?? null))
  if (!target) return 'wait'

  if (isText(target) && !target.readOnly) {
    target.setAttribute(HELD, '')
    target.readOnly = true
  }
  target.focus({ preventScroll: true })
  // Проверяем, а не верим: `focus()` элемент вправе не принять (спрятанный родитель, `inert`), и попытку надо повторить на следующем такте.
  const took = document.activeElement === target
  if (!took) return 'fail'
  seedSince = 0
  markTile(target)
  syncRail()
  return 'ok'
}

/// Кто держал фокус до открытия окна. Закрытое окно уносит фокус с собой (`activeElement` становится `body`), и сторож пустого фокуса сеял бы заново, уводя к началу экрана.
let beforeDialog: HTMLElement | null = null

/// DOM-узел постера может быть пересоздан после возврата с карточки. Запоминаем его
/// стабильный номер, чтобы восстановить фокус на новой кнопке и не отдавать стрелку
/// встроенной пространственной навигации WebView.
let lastPageFocusId: string | null = null
let restoreFocusTimer: ReturnType<typeof setTimeout> | null = null
let restoreFocusPending = false

/// Кто держал фокус внутри окна последним. Кнопку могли убрать из разметки (`v-if` вопроса) или сделать
/// неактивной (`disabled`), и фокусу осталось бы стать ни на чём — а за занавесом его не видно.
let lastInDialog: HTMLElement | null = null

// Один тайтл может одновременно быть в планах, в студии и в рейтинге.
function homeFocusKey(el: HTMLElement): string | null {
  const id = el.closest<HTMLElement>('[data-am-focus-id]')?.dataset.amFocusId
  if (id === undefined) return null
  const label = el.closest('[data-am-row]')?.getAttribute('aria-label') ?? ''
  return label + ':' + id
}

function rememberFocus(e: FocusEvent): void {
  const el = e.target
  if (!(el instanceof HTMLElement)) return
  if (el === document.body) return

  if (el.closest('[role="dialog"]') !== null) {
    lastInDialog = el
    return
  }
  if (parseHash(location.hash).name === 'home' && !restoreFocusPending) {
    lastPageFocusId = homeFocusKey(el)
  }
  beforeDialog = el
}

function restorePageFocus(): void {
  if (parseHash(location.hash).name !== 'home' || lastPageFocusId === null) {
    restoreFocusPending = false
    return
  }
  restoreFocusPending = true
  if (restoreFocusTimer !== null) clearTimeout(restoreFocusTimer)

  let left = 25
  const attempt = (): void => {
    // Выбор главной в меню имеет приоритет над возвратом к постеру.
    if (document.activeElement?.closest('.am-side')) {
      restoreFocusTimer = null
      restoreFocusPending = false
      return
    }
    if (parseHash(location.hash).name !== 'home' || lastPageFocusId === null) return
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-am-focus-id]')).find(
      (el) => homeFocusKey(el) === lastPageFocusId && !el.hasAttribute('disabled') && seen(el),
    )
    if (target) {
      target.focus({ preventScroll: true })
      if (document.activeElement === target) {
        if (!homeShelf(target))
          target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
        markTile(target)
        restoreFocusTimer = null
        restoreFocusPending = false
        seedDone = true
        seedTries = 0
        syncRail()
        return
      }
    }
    if (--left > 0) restoreFocusTimer = setTimeout(attempt, 100)
    else {
      restoreFocusTimer = null
      restoreFocusPending = false
    }
  }

  restoreFocusTimer = setTimeout(attempt, 0)
}

/// Возврат фокуса туда, откуда открыли окно.
function backToBeforeDialog(): boolean {
  const back = beforeDialog
  if (back === null) return false

  if (!back.isConnected || !seen(back)) {
    beforeDialog = null
    return false
  }

  beforeDialog = null
  back.focus({ preventScroll: true })
  if (document.activeElement !== back) return false

  markTile(back)
  syncRail()
  seedDone = true
  return true
}

/// Возврат фокуса внутрь открытого окна: к прежнему держателю, если он ещё годится, иначе к первому элементу окна. На экран под занавесом фокус не уводим — оттуда его не видно.
function backToInsideDialog(): Seed {
  const dialog = topDialog()
  if (dialog === null) return 'wait'

  const back = lastInDialog
  if (
    back !== null &&
    back.isConnected &&
    back.closest('[role="dialog"]') === dialog &&
    !back.hasAttribute('disabled') &&
    back.tabIndex >= 0 &&
    seen(back)
  ) {
    back.focus({ preventScroll: true })
    if (document.activeElement === back) {
      markTile(back)
      syncRail()
      return 'ok'
    }
  }

  return seedDpad()
}

/// Ставим фокус один раз на «без фокуса» состояние: следующая попытка случится на новом экране.
let seedDone = false

/// Сколько раз фокус не приняли: пустой документ в счёт не идёт, предел — на случай упорно не берущего фокус.
let seedTries = 0

function watchFocus(): void {
  if (inPlayer()) return

  const now = document.activeElement
  if (now instanceof HTMLElement && now !== document.body) {
    seedDone = false
    seedTries = 0
    return
  }

  // Окно открыто — фокус остаётся в нём: под занавесом его не видно, и пульт кажется пропавшим. Так фокус и
  // теряется: кнопку убрали из разметки (`v-if`) или сделали неактивной (`disabled`).
  if (topDialog() !== null) {
    if (seedDone || seedTries >= 5) return

    const back = backToInsideDialog()
    if (back === 'ok') {
      seedDone = true
      seedTries = 0
      return
    }
    if (back === 'fail') seedTries++
    return
  }

  // После возврата с карточки ждём сохранённый постер. Иначе помеченный
  // календарём день успевает перехватить посев раньше восстановления.
  if (restoreFocusPending) return

  if (backToBeforeDialog()) return

  if (seedDone || seedTries >= 5) return
  const seed = seedDpad()
  if (seed === 'ok') {
    seedDone = true
    seedTries = 0
    return
  }
  if (seed === 'fail') seedTries++
}

function planRail(): void {
  if (railQueued) return
  railQueued = true
  window.setTimeout(syncRail, 0)
}

/// Подключает вождение фокуса стрелками. Возвращает отключатель. Не вмешивается, когда стрелки нужны элементу: раскрытый список (`.am-pick`) листает свои пункты сам.
export function startDpad(): () => void {
  let previousHash = location.hash

  function onHashChange(): void {
    if (location.hash === previousHash) return
    const fromCard = previousHash.startsWith('#/media/')
    const toCard = location.hash.startsWith('#/media/')
    previousHash = location.hash
    restoreFocusPending = false
    if (restoreFocusTimer !== null) clearTimeout(restoreFocusTimer)
    restoreFocusTimer = null
    seedDone = false
    seedTries = 0
    seedSince = 0
    beforeDialog = null
    lastInDialog = null
    planRail()
    if (fromCard && !toCard) restorePageFocus()
    else if (!toCard && parseHash(location.hash).name !== 'home') {
      lastPageFocusId = null
      restoreFocusPending = false
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (inPlayer()) return
    // Enter снимает блокировку поля — только тогда WebView поднимает экранную клавиатуру; на кнопке браузер кликает сам.
    if (e.key === 'Enter') {
      const held = document.activeElement
      if (isText(held) && held.hasAttribute(HELD)) {
        releaseHeld(held)
        // Снимаем фокус и ставим заново: одного `focus()` мало — WebView не пересматривает уже установленное соединение ввода и клавиатуру не показывает. Делаем это внутри нажатия, по жесту.
        held.blur()
        held.focus()
      }
      return
    }

    const dir = DIRS[e.key]
    if (!dir) return
    if (e.metaKey || e.ctrlKey || e.altKey) return

    // Когда ряд ещё не смонтирован, стрелка с пустой страницы
    // не должна сбрасывать позицию к первому элементу (баннеру).
    if (restoreFocusPending && document.activeElement === document.body && !topDialog()) {
      e.preventDefault()
      return
    }
    restoreFocusPending = false

    // Пользователь начал движение раньше, чем полка успела восстановиться:
    // управление остаётся за пультом, отложенный автоповорот фокуса отменяется.
    if (restoreFocusTimer !== null) {
      clearTimeout(restoreFocusTimer)
      restoreFocusTimer = null
    }

    // Пульт взял управление: плашка, притащенная припаркованным указателем на чужой элемент, пусть уходит вместе с первым направлением. Свою фокусную подпись не трогаем.
    hideStaleTip()

    const now = document.activeElement
    if (now instanceof HTMLElement && now.closest('.am-pick')) return

    // Раскрытый список листает пункты сам (PickBox, onArrow): увести фокус — значит разойтись с подсветкой.
    const roll = now instanceof HTMLElement ? now.closest('.am-roll') : null
    if (roll !== null && roll.querySelector('[aria-expanded="true"]') !== null) return

    // Фокус стоит на плите со своей прокруткой: пока есть запас, стрелка вдоль оси крутит её, а не уводит фокус. Иначе за описание не зацепиться — оно кончается за краем, а листать его нечем.
    if (now instanceof HTMLElement && now.hasAttribute(SCROLLER)) {
      const horiz = dir === 'left' || dir === 'right'
      const back = dir === 'up' || dir === 'left'
      const room = plateRoom(now, dir)
      if (room > 1) {
        e.preventDefault()
        const piece = Math.max(48, Math.round((horiz ? now.clientWidth : now.clientHeight) * 0.75))
        const shift = back ? -Math.min(piece, room) : Math.min(piece, room)
        now.scrollBy({ left: horiz ? shift : 0, top: horiz ? 0 : shift, behavior: 'smooth' })
        return
      }
    }

    const root = topDialog()
    const area: ParentNode = root ?? document
    const restored =
      now === document.body && lastPageFocusId !== null
        ? Array.from(document.querySelectorAll<HTMLElement>('[data-am-focus-id]')).find(
            (el) =>
              homeFocusKey(el) === lastPageFocusId && !el.hasAttribute('disabled') && seen(el),
          )
        : null
    const source = restored ?? now
    const origin = source instanceof HTMLElement ? source : undefined
    const measure = measureStep()
    const local = !root && origin ? homeCandidates(origin, dir, measure) : null
    const items =
      local && origin && local.includes(origin) ? local : candidates(area, origin, measure)
    // Пусто — тоже отвечаем сами: отпущенная клавиша досталась бы оболочке WebView, и её пространственная навигация увела бы фокус куда угодно — за занавес окна или в рельс.
    if (items.length === 0) {
      e.preventDefault()
      return
    }

    // Фокус ни на ком — экран только что открыли либо кнопку убрали из разметки. Берём первый элемент
    // содержимого, а не разметки: рельс идёт первым, в окне — крестик шапки, и оба предлагают уйти.
    let target: HTMLElement | null
    if (source instanceof HTMLElement && source !== document.body && items.indexOf(source) >= 0) {
      // На краю горизонтальной полки не перескакиваем по диагонали
      // на кнопки соседних секций. Влево с первой карточки — в меню.
      const storyRow = source.closest('.story.android-tv .track, .story.android-tv .tabs')
      const rail = source.closest('.am-rail[data-am-row]')
      if (storyRow && (dir === 'left' || dir === 'right')) {
        const sibling = dir === 'left' ? source.previousElementSibling : source.nextElementSibling
        target = sibling instanceof HTMLButtonElement ? sibling : null
        if (!target && dir === 'left') target = railActive(items)
        if (!target) {
          e.preventDefault()
          return
        }
      } else if (storyRow && dir === 'down' && storyRow.classList.contains('tabs')) {
        target = storyRow.closest('.story')?.querySelector<HTMLElement>('.track .work') ?? null
      } else if (
        storyRow &&
        dir === 'up' &&
        storyRow.classList.contains('track') &&
        storyRow.closest('.story')?.querySelector('.tabs')
      ) {
        target = storyRow.closest('.story')!.querySelector<HTMLElement>('.tabs button')
      } else if (storyRow) {
        // Выход из длинной ленты: соседняя секция может быть уже постерного ряда.
        target = nearest(
          source,
          dir,
          items.filter((item) => !storyRow.contains(item)),
          measure,
          true,
        )
      } else if (rail && (dir === 'left' || dir === 'right')) {
        const neighbours = items.filter((item) => rail.contains(item))
        target = nearest(source, dir, neighbours, measure)
        if (!target && dir === 'left' && !root) target = railActive(items)
      } else {
        target = nearest(source, dir, items, measure)
      }

      // Прыжок влево с полки встаёт на текущий раздел рельса, а не на ближайший по высоте пункт. Проверяем
      // именно `dir === 'left'` и нахождение цели в рельсе: прыжок вправо и шаги внутри рельса идут обходом.
      if (dir === 'left' && target !== null && target.closest('.am-side') !== null) {
        target = railActive(items) ?? target
      }

      // Переход между полками вверх-вниз — на крайнюю левую цель новой полки, а на чип по геометрии: зайти на
      // ряд отбора и встать надо на «Фильтры». Внутри одного блока правило молчит само (`rowStart`).
      if (target !== null && (dir === 'up' || dir === 'down')) {
        target = rowStart(source, target, items, measure) ?? target
      }

      // Из окна наверх выход есть всегда, и это крестик шапки. Панель стоит колонкой, верхние её строки узки
      // (тумблер, список вида прокси), и крестик с ними по горизонтали не перекрывается.
      if (target === null && root !== null && dir === 'up') {
        target =
          items.find(function (el) {
            return el !== now && el.hasAttribute(LAST)
          }) ?? null
      }

      // Последний проход: в окне вбок идти больше нечем. Без него узкая строка посреди панели оставалась без
      // ответа на стрелку вверх или вниз.
      if (target === null && root !== null && (dir === 'up' || dir === 'down')) {
        target = nearest(source, dir, items, measure, true)
      }
    } else if (root !== null) {
      // Фокус в окне пуст — WebView его отпустил, панель перерисовалась. Сеем на первую живую цель: шагать
      // дальше не от чего, а попытка «сдвинуть» фокус от `body` уводила в дальний угол панели.
      const inside = items.filter(function (el) {
        return !el.hasAttribute(LAST) && nonSeed(el)
      })
      target = inside[0] ?? items[0] ?? null
    } else {
      // Фокус пуст — то же, что и посев: берём ту же цель, что и сторож, иначе первое нажатие встало бы на первый
      // элемент разметки, а через такт сторожа фокус прыгнул бы на помеченный день.
      target = pageStart(items)
    }
    // Некуда — толкаем прокрутку сами. `preventDefault` обязателен даже когда прокручивать нечего: отпущенное
    // нажатие достаётся оболочке, а та водит фокус своим порядком и уводит его в рельс.
    if (!target) {
      e.preventDefault()
      if (now instanceof HTMLElement && !now.closest('.am-fran')) nudge(now, dir, root)
      return
    }

    // Прокрутка минимальная (`nearest`), а не к центру: центрирование за шаг сдвигает карусель на полэкрана, а ленивые постеры приходят разом. Поле вводим с блокировкой, иначе WebView поднимает клавиатуру сразу.
    if (isText(target) && !target.readOnly) {
      target.setAttribute(HELD, '')
      target.readOnly = true
    }

    e.preventDefault()
    seat(target, dir === 'up' || dir === 'down', root)
    planRail()
  }

  function onFocusOut(e: FocusEvent): void {
    if (e.target instanceof HTMLElement) releaseHeld(e.target)
    planRail()
  }

  // Касание — тот же смысл, что Enter: снимаем блокировку до того, как браузер поставит фокус.
  function onPointerDown(e: PointerEvent): void {
    if (e.target instanceof HTMLElement) releaseHeld(e.target)
  }

  const stopShelf = watchHomeShelf()
  window.addEventListener('keydown', onKey)

  // Сторож пустого фокуса. По событиям его не дёрнуть: при смене экрана прежний владелец фокуса удаляется молча, и ни `focusout`, ни `focusin` не приходят. Проверка дешёвая — одно чтение `activeElement`.
  const watch = window.setInterval(watchFocus, 400)

  // `click` слушается отдельно: нажатие ОК уводит на другой экран, разметка перерисовывается, и `focusout` не приходит.
  document.addEventListener('focusin', planRail)
  document.addEventListener('focusin', rememberFocus)
  document.addEventListener('focusout', onFocusOut)
  document.addEventListener('click', planRail)
  document.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('hashchange', onHashChange)

  return function () {
    stopShelf()
    window.clearInterval(watch)
    window.removeEventListener('keydown', onKey)
    document.removeEventListener('focusin', planRail)
    document.removeEventListener('focusin', rememberFocus)
    document.removeEventListener('focusout', onFocusOut)
    document.removeEventListener('click', planRail)
    document.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('hashchange', onHashChange)
    if (restoreFocusTimer !== null) clearTimeout(restoreFocusTimer)
    restoreFocusTimer = null
    lastPageFocusId = null
    restoreFocusPending = false
  }
}
