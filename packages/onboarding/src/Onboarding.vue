<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { Bridge } from '@/bridge'
import { Logger } from '@/utils/logger'

import still from '../assets/sakura.webp'
import InkBackdrop from './InkBackdrop.vue'
import { REPOSITORY, SLIDES, type OnboardingAssets } from './content'
import { completeOnboarding } from './first-launch'
import FeatureScene from './FeatureScene.vue'
import { DOCUMENTS } from './legal'

const props = defineProps<OnboardingAssets>()
const emit = defineEmits<{ accepted: []; complete: [] }>()
let accepted = false

const step = ref(0)
const agreed = ref(false)
const saving = ref(false)
const saveError = ref('')
const linkError = ref('')
const content = ref<HTMLElement | null>(null)
const title = ref<HTMLHeadingElement | null>(null)
const previousButton = ref<HTMLButtonElement | null>(null)
const nextButton = ref<HTMLButtonElement | null>(null)
const consent = ref<HTMLInputElement | null>(null)

const slides = props.windowControls
  ? SLIDES
  : SLIDES.filter((s) => s.kind !== 'feature' || s.scene !== 'stats')
const slide = computed(() => slides[step.value] ?? SLIDES[0])
const scene = computed(() =>
  slide.value.kind === 'feature' ? slide.value.scene : slide.value.kind,
)
const description = computed(() => {
  const current = slide.value
  if (scene.value === 'player' && props.phone)
    return 'Выберите озвучку и запустите серию. Плеер откроется в альбомном режиме. Если прервётесь, продолжить с той же минуты можно из «Недавних серий» на главной.'
  if (scene.value === 'transfer' && props.television)
    return 'Введите в настройках свой ник на AniList или Шикимори. Для MyAnimeList сначала загрузите XML-файл в AniMori на телефоне или ПК, затем перенесите список на ТВ через резервную копию.'
  if (scene.value === 'cloud' && props.television)
    return 'На телефоне или ПК сохраните копию списка на Яндекс Диске. Затем на телевизоре откройте настройки AniMori и восстановите коллекцию по ссылке или коду.'
  return 'description' in current ? current.description : ''
})
let touch: { x: number; y: number } | undefined
function touchStart(e: TouchEvent) {
  const point = e.touches[0]
  touch =
    props.phone && e.touches.length === 1 && point
      ? { x: point.clientX, y: point.clientY }
      : undefined
}
function touchEnd(e: TouchEvent) {
  const start = touch,
    end = e.changedTouches[0]
  touch = undefined
  if (!start || !end || e.touches.length) return
  const dx = end.clientX - start.x
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(end.clientY - start.y) * 1.6)
    void move(dx < 0 ? 1 : -1)
}

const last = computed(() => step.value === slides.length - 1)
const nextDisabled = computed(
  () => saving.value || ((slide.value.kind === 'agreement' || last.value) && !agreed.value),
)

function focusStep(direction: -1 | 1): void {
  if (!props.television) {
    title.value?.focus({ preventScroll: true })
    return
  }

  const target =
    slide.value.kind === 'agreement' && !agreed.value
      ? consent.value
      : direction < 0 && step.value > 0
        ? previousButton.value
        : nextButton.value
  target?.focus({ preventScroll: true })
}

function onConsentEnter(event: KeyboardEvent): void {
  if (!props.television) return
  event.preventDefault()
  if (!event.repeat) agreed.value = !agreed.value
}

function onContentDown(event: KeyboardEvent): void {
  if (!props.television) return
  event.preventDefault()
  event.stopPropagation()
  const target = nextDisabled.value ? previousButton.value : nextButton.value
  target?.focus({ preventScroll: true })
}

function onActionsArrow(event: KeyboardEvent, direction: -1 | 1): void {
  if (!props.television) return
  event.preventDefault()
  event.stopPropagation()
  if (direction < 0 && consent.value) {
    consent.value.focus()
    return
  }
  const body = content.value
  if (body && body.scrollHeight > body.clientHeight) {
    body.scrollBy({ top: direction * body.clientHeight * 0.75 })
  }
}

let releaseBack: (() => void) | undefined
watch(step, (index) => {
  if (index === 0) {
    releaseBack?.()
    releaseBack = undefined
  } else {
    releaseBack ??= (props.television ?? props.phone)?.pushBackStop(() => {
      void move(-1)
      return true
    })
  }
})
onMounted(() => {
  if (props.television) focusStep(1)
})
onBeforeUnmount(() => releaseBack?.())

async function move(direction: -1 | 1): Promise<void> {
  if (saving.value || (direction > 0 && nextDisabled.value)) return
  const target = step.value + direction
  if (target < 0 || target >= slides.length) return
  if (direction > 0 && slide.value.kind === 'agreement' && agreed.value && !accepted) {
    accepted = true
    emit('accepted')
  }
  step.value = target
  linkError.value = ''
  saveError.value = ''
  await nextTick()
  if (content.value) content.value.scrollTop = 0
  focusStep(direction)
}

async function openLink(url: string): Promise<void> {
  linkError.value = ''
  try {
    await Bridge.shell.openExternal(url)
  } catch (error) {
    Logger('WARN', 'Онбординг: ссылка не открылась', error)
    linkError.value = 'Не удалось открыть ссылку. Её можно открыть повторно.'
  }
}

async function next(): Promise<void> {
  if (nextDisabled.value) return
  if (!last.value) {
    await move(1)
    return
  }
  saving.value = true
  saveError.value = ''
  try {
    await completeOnboarding()
    emit('complete')
  } catch (error) {
    Logger('ERROR', 'Онбординг: не удалось сохранить согласие', error)
    saveError.value = 'Не удалось сохранить согласие. Сохранение можно повторить.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main
    class="am-intro"
    :class="{ 'am-intro--television': television, 'am-intro--phone': phone }"
    aria-labelledby="am-intro-title"
  >
    <div v-if="television" class="ink" aria-hidden="true" />
    <InkBackdrop v-else class="ink" />
    <div class="wash" />
    <div class="sheet" :class="{ 'sheet--desktop': windowControls }">
      <header data-tauri-drag-region>
        <div class="mark"><img :src="still" alt="" />AniMori</div>
        <div class="number" aria-hidden="true">
          <b>{{ String(step + 1).padStart(2, '0') }}</b> /
          {{ String(slides.length).padStart(2, '0') }}
        </div>
        <component :is="windowControls" v-if="windowControls" />
      </header>
      <div
        ref="content"
        class="am-intro__scroll"
        @keydown.down="onContentDown"
        @touchstart.passive="touchStart"
        @touchend.passive="touchEnd"
        @touchcancel="touch = undefined"
      >
        <div class="spread">
          <FeatureScene :scene="scene" :tv="!!television" />
          <div :key="scene" class="am-intro__copy" :class="{ welcome: !step }">
            <div class="cap">{{ slide.label }}</div>
            <h1 id="am-intro-title" ref="title" tabindex="-1">
              {{ slide.title }}{{ step ? ' ' : '' }}<i>{{ slide.accent }}</i>
            </h1>
            <p v-if="description">{{ description }}</p>
            <template v-if="slide.kind === 'agreement'">
              <ul class="am-intro__documents">
                <li v-for="doc in DOCUMENTS" :key="doc.id">
                  <template v-if="television">
                    <img :src="television.documentCodes[doc.id]" alt="QR-код" />
                    <span>{{ doc.title }}</span>
                  </template>
                  <a v-else :href="doc.url" @click.prevent="openLink(doc.url)">
                    {{ doc.title }} <span aria-hidden="true">↗</span>
                  </a>
                </li>
              </ul>
              <label class="am-intro__consent">
                <input
                  ref="consent"
                  v-model="agreed"
                  type="checkbox"
                  @keydown.enter="onConsentEnter"
                />
                <span>
                  Я принимаю Условия использования и подтверждаю, что ознакомился с Политикой
                  обработки персональных данных.
                </span>
              </label>
            </template>

            <div v-else-if="last" class="am-intro__support">
              <figure v-if="television" class="am-intro__qr-repository">
                <img :src="television.repositoryCode" alt="" />
                <figcaption>Поставить звёздочку на GitHub</figcaption>
              </figure>
              <a
                v-else
                class="am-intro__repository"
                :href="REPOSITORY"
                @click.prevent="openLink(REPOSITORY)"
              >
                Поставить звёздочку на GitHub <span aria-hidden="true">↗</span>
              </a>
            </div>

            <p v-if="linkError" class="am-intro__error" role="status">{{ linkError }}</p>
          </div>
        </div>
      </div>
      <footer>
        <p v-if="saveError" class="am-intro__error" role="alert">{{ saveError }}</p>
        <div
          class="steps"
          role="progressbar"
          :aria-valuenow="step + 1"
          aria-valuemin="1"
          :aria-valuemax="slides.length"
          aria-label="Прохождение знакомства"
        >
          <i
            v-for="(_, index) in slides"
            :key="index"
            :class="{ done: index < step, on: index === step }"
          />
        </div>
        <div
          class="am-intro__actions"
          @keydown.up="onActionsArrow($event, -1)"
          @keydown.down="onActionsArrow($event, 1)"
        >
          <button
            v-show="step > 0"
            ref="previousButton"
            type="button"
            class="back"
            aria-label="Предыдущий слайд"
            :disabled="step === 0 || saving"
            @click="move(-1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12H3m8-8-8 8 8 8" /></svg>
          </button>
          <button
            ref="nextButton"
            type="button"
            class="am-intro__next"
            :disabled="nextDisabled"
            @click="next"
          >
            {{ last ? 'Открыть AniMori' : step ? 'Далее' : 'Начать' }}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18m-8-8 8 8-8 8" /></svg>
          </button>
        </div>
      </footer>
    </div>
  </main>
</template>
<style scoped src="./onboarding.css"></style>
<style scoped src="./onboarding-tv.css"></style>
