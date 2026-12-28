<script setup lang="ts">
import DialogMotion from '../../../../packages/discovery/DialogMotion.vue'
// Корень приложения. Выбор экрана по адресу и подписка на смену; рамка — в AppShell. Окошко человека здесь же: открывают и состав тайтла, и ссылка из любого описания.
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  type Component,
} from 'vue'

import { markFirstPaint } from '@/core/playable'

import { dismissBoot } from '../../../../packages/startup/boot'
import { refreshAuth, watchAuth } from './auth/session'
import AppShell from './components/AppShell.vue'
import NetToast from './components/NetToast.vue'
import UpdateBox from './components/UpdateBox.vue'
import { closePerson, shownPerson } from './person-layer'
import { usePosterMotion } from '../../../../packages/discovery/poster-motion'
import { currentRoute, startRouter } from './router'
import type { ScreenName } from './router/routes'
import { updateOpen } from './update'
import './styles/theme.css'
import './styles/lain.css'

// Полный набор имён обязателен: забытый экран уронит проверку типов, а не вскроется пустым окном у пользователя.
const SCREENS: Record<ScreenName, Component> = {
  home: defineAsyncComponent(() => import('./screens/HomeScreen.vue')),
  lists: defineAsyncComponent(() => import('./screens/ListsScreen.vue')),
  history: defineAsyncComponent(() => import('./screens/HistoryScreen.vue')),
  search: defineAsyncComponent(() => import('./screens/SearchScreen.vue')),
  media: defineAsyncComponent(() => import('./screens/MediaScreen.vue')),
  studio: defineAsyncComponent(() => import('./screens/StudioScreen.vue')),
  // Плеер тянет за собой hls.js: отложенная загрузка здесь не украшение.
  player: defineAsyncComponent(() => import('./screens/PlayerScreen.vue')),
  settings: defineAsyncComponent(() => import('./screens/SettingsScreen.vue')),
  log: defineAsyncComponent(() => import('./screens/LogScreen.vue')),
}

// Окошко грузится по надобности: большая часть запусков обходится без него.
const PersonSheet = defineAsyncComponent(() => import('./components/PersonSheet.vue'))

usePosterMotion(currentRoute)

const screen = computed<Component>(() => SCREENS[currentRoute.value.name])

// Ошибка загрузки экрана оставляет доступной рамку приложения и выбор другого раздела.
onErrorCaptured(() => {
  void dismissBoot()
})

let stopRouter: (() => void) | null = null
let stopAuth: (() => void) | null = null

onMounted(() => {
  stopRouter = startRouter()

  // Состояние входа нужно всем экранам, а не только настройкам: без него запросы идут без подписи. Свой список выглядит пустым. Ошибка не роняет запуск: без входа приложение работает.
  void refreshAuth().catch((e: unknown) => {
    console.error('AniMori: состояние входа не прочитано', e)
  })

  // Вход случается в стороннем окне, и ждать его надо всю жизнь окна, а не пока открыт экран настроек.
  void watchAuth()
    .then((stop) => {
      stopAuth = stop
    })
    .catch((e: unknown) => {
      console.error('AniMori: подписка на вход не удалась', e)
    })

  // Очередь меток доступности ждёт этого сигнала: до первой отрисовки её запросы отнимали бы слоты у самих полок. Два кадра, а не один: первый лишь сообщает, что разметка собрана.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      markFirstPaint()
    })
  })
})

onBeforeUnmount(() => {
  stopAuth?.()
  stopAuth = null

  if (stopRouter === null) return
  stopRouter()
  stopRouter = null
})
</script>

<template>
  <AppShell>
    <component :is="screen" @vue:mounted="dismissBoot" />
  </AppShell>

  <!-- Рядом с рамкой, а не внутри неё: блюр рельса создаёт свой контекст
       наложения, и окошко внутри него прижалось бы к содержимому. -->
  <Teleport to="body">
    <DialogMotion>
      <PersonSheet v-if="shownPerson" :start="shownPerson" @close="closePerson" />
    </DialogMotion>
  </Teleport>
  <!-- Окно обновления уводится в body само (Teleport). Открыто оно бывает редко,
       но открыть его могут откуда угодно, поэтому стоит здесь, в корне. -->
  <UpdateBox :open="updateOpen" @close="updateOpen = false" />

  <!-- Вне рамки: плашка лежит поверх всего экрана и не должна попадать под блюр рельса. -->
  <NetToast />
</template>
