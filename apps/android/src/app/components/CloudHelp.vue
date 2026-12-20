<script setup lang="ts">
import { Bridge } from '@/bridge'
import SettingsSheet from './SettingsSheet.vue'

defineProps<{
  /** Открыта ли модалка. */
  open: boolean
  /** Путь к файлу копии: спрашивается у ядра, а не переписывается здесь. */
  path: string
}>()

const emit = defineEmits<{ close: [] }>()

/** Где человек заводит своё приложение Яндекса и берёт пропуск. */
const YANDEX_OAUTH_URL = 'https://oauth.yandex.com/client/new/'

function onOauth(): void {
  void Bridge.shell.openExternal(YANDEX_OAUTH_URL)
}
</script>

<template>
  <SettingsSheet :open="open" title="Облачная копия" hide-footer @close="emit('close')">
    <div class="am-reference">
      <h4 class="am-modal__h">Где взять токен Яндекс Диска?</h4>
      <ol>
        <li>
          Открыть
          <button class="am-modal__link" type="button" @click="onOauth">oauth.yandex.com</button>
          и выбрать «Создать приложение».
        </li>
        <li>Название — любое.</li>
        <li>Платформы → «Веб-сервисы» → кнопка «Подставить URL для отладки».</li>
        <li>Доступ к данным → «Приложения на Диске» (<code>cloud_api:disk.app_folder</code>).</li>
        <li>Создать приложение и скопировать <b>ClientID</b> с его страницы.</li>
        <li>
          Открыть в браузере
          <code>https://oauth.yandex.ru/authorize?response_type=token&amp;client_id=CLIENT_ID</code>
          и разрешить доступ.
        </li>
        <li>
          Скопировать токен из адресной строки. Он находится между
          <code>access_token=</code> и первым <code>&amp;</code>.
        </li>
        <li>«Подключить» → поле «Токен Яндекс Диска» → «Проверить и сохранить».</li>
      </ol>

      <h4 class="am-modal__h">Копия списка</h4>
      <p>
        Для работы с файлом на Яндекс Диске есть кнопки «Сохранить копию» и «Восстановить копию».
        Путь к файлу
        <code>{{ path }}</code>.
      </p>

      <h4 class="am-modal__h">Перенос на другое устройство</h4>
      <ol>
        <li>Нажать «Создать ссылку», затем скопировать ссылку или записать код.</li>
        <li>На другом устройстве ввести ссылку или код и нажать «Найти копию».</li>
        <li>Выбрать «Добавить недостающие записи» или «Заменить текущий список».</li>
      </ol>

      <div class="am-modal__warn">
        Копия доступна всем, у кого есть ссылка. После переноса доступ можно закрыть кнопкой
        «Закрыть доступ».
      </div>
    </div>
  </SettingsSheet>
</template>

<style scoped>
/* Адреса и права в тексте — набранные, а не пересказанные: их копируют как есть.
   Перенос по любому месту обязателен: ссылка с ClientID в одну строку панели не встаёт. */
.am-reference code {
  padding: 1px 6px;
  font-size: 12px;
  background: var(--am-fill-2);
  border-radius: var(--am-r-s);
  overflow-wrap: anywhere;
}

/* Предупреждение тем же тоном, что и вопросы в панели: это не поломка,
   и красным его показывать неправильно. */
.am-modal__warn {
  padding: 11px 13px;
  background: color-mix(in srgb, var(--am-warn) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--am-warn) 42%, transparent);
  border-radius: var(--am-r-m);
}

.am-modal__link {
  padding: 0;
  font: inherit;
  color: var(--am-link-text);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  background: none;
  border: 0;
}
</style>
