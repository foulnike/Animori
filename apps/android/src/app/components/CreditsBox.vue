<script setup lang="ts">
import { ref } from 'vue'
import SettingsSheet from './SettingsSheet.vue'
import { canOpenOutside } from '../platform'
import { Bridge } from '@/bridge'

import { DOCUMENTS } from '../../../../../packages/onboarding/src/legal'

/** Открыто ли окно. */
const open = ref(false)
const outside = canOpenOutside()

/** Список источников. Порядок — по роли в программе: сперва то, что стоит на каждой карточке. */
const SOURCES = [
  { name: 'AniList', what: 'каталог, списки, расписание выхода' },
  { name: 'Шикимори', what: 'русские названия, описания, персонажи и авторы' },
  { name: 'Kodik, AniLiberty', what: 'ссылки на видео' },
  { name: 'AnimeThemes', what: 'названия и исполнители музыкальных тем' },
  { name: 'animori-data', what: 'датасет русских названий, CC0-1.0' },
]

function onClose(): void {
  open.value = false
}

/** Открыть правовой документ: внешний адрес — только через оболочку. */
function onDoc(url: string): void {
  void Bridge.shell.openExternal(url)
}
</script>
<template>
  <div class="am-credits">
    <button class="am-credits__btn" type="button" @click="open = true">
      <svg
        class="am-credits__icon"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M10 2.5v15m-4 0h8M5 5h10M5 5l-3 7h6L5 5Zm10 0-3 7h6l-3-7ZM2 12a3 3 0 0 0 6 0m4 0a3 3 0 0 0 6 0"
        />
      </svg>
      <span>Источники и права</span>
    </button>

    <SettingsSheet :open="open" title="Источники и права" hide-footer @close="onClose">
      <div class="am-reference">
        <h4 class="am-modal__h">Откуда данные</h4>
        <ul>
          <li v-for="source in SOURCES" :key="source.name">
            <b>{{ source.name }}</b> — {{ source.what }}
          </li>
        </ul>

        <h4 class="am-modal__h">Права и лицензии</h4>
        <p class="am-modal__rights">
          Сведения об авторах описаний указаны на страницах источников. Лицензии зависимостей
          перечислены в THIRD-PARTY.md.
        </p>

        <h4 class="am-modal__h">Правовые документы</h4>
        <ul>
          <li v-for="doc in DOCUMENTS" :key="doc.url">
            <button v-if="outside" class="am-modal__link" type="button" @click="onDoc(doc.url)">
              {{ doc.title }}
            </button>
            <template v-else>{{ doc.title }} — {{ doc.url }}</template>
          </li>
        </ul>
      </div>
    </SettingsSheet>
  </div>
</template>
<style scoped>
.am-modal__link {
  min-height: var(--am-touch);
  padding: 0;
  font: inherit;
  color: var(--am-link-text);
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
  background: none;
  border: 0;
}

.am-credits {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--am-line-soft);
}

.am-credits__btn {
  display: inline-flex;
  align-items: center;
  min-height: var(--am-touch);
  justify-content: center;
  gap: 8px;
  padding: 8px 13px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-text);
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-s);
  transition:
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-credits__icon {
  flex: none;
  width: 16px;
  height: 16px;
}

.am-credits__btn:hover:where(:not(.am-lite *)) {
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
}
</style>
