# Участие в разработке AniMori

Задавайте вопросы и обсуждайте идеи в [Discussions](https://github.com/foulnike/Animori/discussions). Об ошибках пишите в [Issues](https://github.com/foulnike/Animori/issues/new/choose). Об уязвимостях [сообщайте приватно](docs/SECURITY.md).

1. Создайте ветку от `main`. Подготовьте окружение по [инструкции по сборке](README.md#сборка).
2. Общую логику меняйте в `packages/core`. Для платформенных правок проверьте [синхронные копии](docs/dev/DUPLICATES.md).
3. Из корня запустите `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run drift` и `npm run sync:check`.
4. Откройте PR в `main`. Укажите затронутые платформы, что проверили и что осталось проверить.

Соблюдайте [правила поведения](CODE_OF_CONDUCT.md).
