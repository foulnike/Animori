<div align="center">

<img src="apps/windows/src-tauri/icons/128x128@2x.png" width="112" alt="AniMori">

# AniMori

### Смотрите аниме и ведите списки — на ПК, ТВ и телефоне

Неофициальный клиент AniList для Windows, Android TV и телефона.

[![Лицензия](https://img.shields.io/badge/Лицензия-MIT-02A9FF?style=flat-square&labelColor=0B1622)](LICENSE)
[![Windows](https://img.shields.io/badge/Windows%2010%2F11-0078D4?style=flat-square&logo=windows&logoColor=white)](apps/windows)
[![Android TV](https://img.shields.io/badge/Android%20TV%207.0%2B-3DDC84?style=flat-square&logo=androidtv&logoColor=black)](apps/android-tv)
[![Android](https://img.shields.io/badge/Android%207.0%2B-3DDC84?style=flat-square&logo=android&logoColor=black)](apps/android)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-CE422B?style=flat-square&logo=rust&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue%203-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white)
![Tauri 2](https://img.shields.io/badge/Tauri%202-FFC131?style=flat-square&logo=tauri&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Kotlin](https://img.shields.io/badge/Kotlin-7F52FF?style=flat-square&logo=kotlin&logoColor=white)
![Claude](https://img.shields.io/badge/Claude-D97757?style=flat-square&logo=claude&logoColor=white)

**[Скачать для Windows](https://github.com/foulnike/Animori/releases/latest)** ·
**[Скачать APK для Android TV](https://github.com/foulnike/Animori/releases/tag/android-tv-v3.4.2)** ·
**[Скачать APK для телефона](https://github.com/foulnike/Animori/releases/tag/android-v3.4.2)** ·
[Сборка из исходников](#сборка)

</div>

На главной доступен быстрый и расширенный подбор «Что посмотреть сегодня?». Рекомендации и порядок тайтлов на полке «В моих планах» учитывают оценки и историю просмотров.

## Актуальные версии

| Приложение | Версия | Скачать |
| :--- | :--- | :--- |
| **Windows** 10/11 | 3.4.2 | [MSI, NSIS и Portable (x64)](https://github.com/foulnike/Animori/releases/latest) |
| **Android TV** 7.0+ | 3.4.2 | [APK arm64 и armv7](https://github.com/foulnike/Animori/releases/tag/android-tv-v3.4.2) |
| **Телефон** (Android 7.0+) | 3.4.2 | [APK arm64 и armv7](https://github.com/foulnike/Animori/releases/tag/android-v3.4.2) |

## Связь с разработчиком

Вопросы по работе AniMori и предложения по улучшению можно обсудить в [Discussions](https://github.com/foulnike/Animori/discussions). Об ошибках сообщайте в [Issues](https://github.com/foulnike/Animori/issues), а для личных обращений пишите на [foulnike@protonmail.com](mailto:foulnike@protonmail.com).

---

> [!WARNING]
> **Видеоисточники.** Встроенный плеер открывает потоки сторонних сервисов
> (Kodik, Anilibria), не связанных с AniMori и не являющихся
> правообладателями. Программа не размещает, не хранит и не копирует
> видеоматериал, лицензий на него не получает и прав на распространение не
> имеет; источники не проверяются, законность и доступность контента не
> гарантируются. За выбор источника и за просмотр отвечает пользователь.

## Настольное приложение

**Windows 10/11**. Установщик, MSI или портативный архив без
установки — в [выпусках](https://github.com/foulnike/Animori/releases/latest).

<table>
  <tr>
    <td width="50%"><a href="apps/windows/assets/screenshots/home.png"><img src="apps/windows/assets/screenshots/home.png" alt="Главная с баннером «Ковбой Бибоп» и полками личного списка"></a><br><sub><b>Главная.</b> Продолжение просмотра и планы.</sub></td>
    <td width="50%"><a href="apps/windows/assets/screenshots/discovery.png"><img src="apps/windows/assets/screenshots/discovery.png" alt="Главная с подборкой Kyoto Animation, жанрами и рейтингом AniList"></a><br><sub><b>Подборки.</b> Студии, жанры и топ-100 AniList.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="apps/windows/assets/screenshots/lists.png"><img src="apps/windows/assets/screenshots/lists.png" alt="Личный список аниме с сортировкой по оценке"></a><br><sub><b>Моё.</b> Статусы, оценки и прогресс просмотра.</sub></td>
    <td width="50%"><a href="apps/windows/assets/screenshots/stats.png"><img src="apps/windows/assets/screenshots/stats.png" alt="Сводка просмотров и сравнение личных оценок с рейтингом AniList"></a><br><sub><b>Статистика.</b> Время просмотра и сравнение оценок.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="apps/windows/assets/screenshots/media.png"><img src="apps/windows/assets/screenshots/media.png" alt="Карточка аниме «Ковбой Бибоп»"></a><br><sub><b>Карточка аниме.</b> Описание, кадры, франшиза и персонажи.</sub></td>
    <td width="50%"><a href="apps/windows/assets/screenshots/player.png"><img src="apps/windows/assets/screenshots/player.png" alt="Плеер со списком серий и кадрами превью"></a><br><sub><b>Плеер.</b> Выбор серии и озвучки.</sub></td>
  </tr>
</table>

Перенос списка — из AniList, с Шикимори по нику или файлом выгрузки MyAnimeList.
Экспорт — в тот же XML, который принимают AniList, Шикимори и Kitsu, или копия в облако.
Смотрите в отдельном окне или передавайте на телевизор.
Подробности — в [apps/windows](apps/windows).

## Приложение для телевизора

**Android TV, Android 7.0 и новее**.

<table>
  <tr>
    <td width="50%"><a href="apps/android-tv/screens/home.png"><img src="apps/android-tv/screens/home.png" alt="Главная — Баннер и быстрые действия"></a><br><sub><b>Главная.</b> Баннер и быстрые действия.</sub></td>
    <td width="50%"><a href="apps/android-tv/screens/home-2.png"><img src="apps/android-tv/screens/home-2.png" alt="Главная — Жанры и топ-100 AniList"></a><br><sub><b>Главная.</b> Жанры и топ-100 AniList.</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="apps/android-tv/screens/anime.png"><img src="apps/android-tv/screens/anime.png" alt="Карточка аниме — Описание и сведения о тайтле"></a><br><sub><b>Карточка аниме.</b> Описание и сведения о тайтле.</sub></td>
    <td width="50%"><a href="apps/android-tv/screens/my-list.png"><img src="apps/android-tv/screens/my-list.png" alt="Моё — Поиск, статусы и оценки"></a><br><sub><b>Моё.</b> Поиск, статусы и оценки.</sub></td>
  </tr>
</table>

APK в [выпусках](https://github.com/foulnike/Animori/releases):
`AniMori_3.4.2_armv7.apk` для 32-разрядных приставок и `AniMori_3.4.2_arm64.apk`
для 64-разрядных.
Подробности — в [apps/android-tv](apps/android-tv).

## Приложение для телефона

**Android 7.0 и новее**.

<table>
  <tr>
    <td width="25%" valign="top"><a href="apps/android/screens/phone-home.png"><img src="apps/android/screens/phone-home.png" alt="Главная с баннером «Ковбой Бибоп» и недавними сериями"></a><br><sub><b>Главная.</b> Баннер и недавние серии.</sub></td>
    <td width="25%" valign="top"><a href="apps/android/screens/phone-discovery.png"><img src="apps/android/screens/phone-discovery.png" alt="Главная с подборкой Kyoto Animation и фильтрами по жанрам"></a><br><sub><b>Подборки.</b> Студии и жанры.</sub></td>
    <td width="25%" valign="top"><a href="apps/android/screens/phone-card.png"><img src="apps/android/screens/phone-card.png" alt="Карточка «Ковбоя Бибопа» с рейтингами и прогрессом просмотра"></a><br><sub><b>Карточка аниме.</b> Рейтинги и описание.</sub></td>
    <td width="25%" valign="top"><a href="apps/android/screens/phone-lists.png"><img src="apps/android/screens/phone-lists.png" alt="Личный список с оценками и прогрессом просмотра"></a><br><sub><b>Моё.</b> Поиск и фильтры по статусу.</sub></td>
  </tr>
</table>

APK в [выпусках](https://github.com/foulnike/Animori/releases):
`AniMori_3.4.2_arm64.apk` для 64-разрядных телефонов и `AniMori_3.4.2_armv7.apk`
для 32-разрядных.
Подробности — в [apps/android](apps/android).

## Сборка

Нужен Node.js 24 или новее (npm 11): lock репозитория сгенерирован npm 11 и не
встаёт под npm 10 с Node 20/22. Для Android дополнительно Android SDK и NDK.

```bash
npm ci
npm test
npm run typecheck
```

Разработка — из каталога приложения:

```bash
cd apps/windows   && npm run tauri dev
cd apps/android-tv && npm run tauri -- android dev
cd apps/android   && npm run tauri -- android dev   # туннель adb: см. apps/android
```

Для выпуска 3.4.2 используются теги `windows-v3.4.2`, `android-tv-v3.4.2` и `android-v3.4.2`.

## Устройство репозитория

[Индекс доступности Kodik](docs/KODIK.md) общий для Windows, Android и Android TV. Обновляется из [animori-data](https://github.com/foulnike/animori-data).

| Каталог | Что в нём |
| :--- | :--- |
| `packages/core` | Общее ядро: данные, снимок, облачная копия, видео |
| `apps/windows` | Настольное приложение: экраны и оболочка |
| `apps/android-tv` | Приложение для телевизора: экраны и оболочка |
| `apps/android` | Приложение для телефона: экраны и оболочка |
| `docs` | Документация: правовая и для разработчиков — [оглавление](docs/README.md) |

## Лицензия

[MIT](LICENSE). Зависимости приходят со своими лицензиями — перечень в
[THIRD-PARTY.md](docs/THIRD-PARTY.md), он собирается из `package-lock.json`. Русские названия и
описания приходят из [Shikimori](https://shiki-mori.com);
датасет собирается в [animori-data](https://github.com/foulnike/animori-data). Проект
неофициальный и с командой AniList не связан.

> [!WARNING]
> В разработке приложения использовались нейросети.

## Правовые документы

- [Политика обработки персональных данных](docs/PRIVACY.md) (русская и английская версии)
- [Условия использования](docs/TERMS.md) (русская и английская версии)
- [Безопасность](docs/SECURITY.md) — как сообщить об уязвимости
