# План аналога RUFP Desktop (досье для нового проекта)

> Документ перенесён из исследования образца. Цель: собрать полный аналог RUFP Desktop
> (кодинг-агент с подпиской) для Windows, macOS, Linux и серверного исполнения —
> облако как n8n, к которому подключаются каналы (Telegram и другие).
> iOS/Android и интеграция с Bitrix вне текущего объёма (решение от 2026-11-23).

## 1. Что такое образец

- **Файл-образец:** `rufp-desktop-win-x64.exe` (лежит рядом с этим файлом).
  - 169 133 504 байт, SHA256 `DFBEADE0CD7E3A6F28EA154FA79700B8773D3602CAD8AA69054C54E3602360BA`
  - NSIS-3 Unicode, подпись Yourgood (LV), версия приложения 2.0.38
- **Ключевой факт:** RUFP Desktop — оболочка (Electron) над открытым движком
  **OpenCode (sst/opencode, MIT)**. В `package.json` приложения — зависимость
  `@opencode-ai/core`, в коде остались ID исходного Tauri-приложения
  (`ai.opencode.desktop.dev`). Ядро агента писать с нуля не нужно — исходники
  открыты и допускают коммерческое использование.

## 2. Полный стек образца (подтверждено разбором)

| Слой | Технология |
|---|---|
| Десктоп-оболочка | Electron + electron-vite, React/Vite SPA в renderer |
| Ядро агента | `@opencode-ai/core` (OpenCode, MIT), форкается как `utilityProcess` sidecar с HTTP-сервером внутри |
| Данные | SQLite через drizzle-orm (`opencode.db`), есть схема восстановления БД (`database-recovery/runs`) |
| CLI-движок | `resources/cli/rufp.exe` — Bun-компиляция CLI (133 МБ), отдельный продукт `rufp-cli` v1.1.0 |
| Секреты | `@napi-rs/keyring` (сервис «RUFP Shared Account <id>») + Electron safeStorage; режимы `keyring-v1`/`sqlite-v1` |
| Обновления | electron-updater (NSIS), feed `https://updates.rufp.ru/desktop/latest` (см. `resources/app-update.yml`) |
| Мониторинг | Sentry, release id `desktop@2.0.38` |
| Интеграции | Bitrix MCP (встроенный workspace-пакет `@rufp/bitrix-mcp`) — **не воспроизводим**; вместо него свои MCP-интеграции и каналы (Telegram и др.) |
| Бэкенд сервиса | дашборд `app.rufp.ru`, API `api.rufp.ru/api/v1` (ключи/лимиты), stage на `rufp-dev.ru` |
| Кастомные протоколы | `oc://` — рендер SPA (вместо file://), `rufp-asset://` — вложения; deep links через `setAsDefaultProtocolClient` |
| Прочее | electron-store (настройки), electron-window-state, electron-log, electron-context-menu, marked, Shiki, KaTeX, JetBrains Mono; IPC: ~46 каналов `ipcMain.handle` (списки в гл. 4) |

Каналы IPC (полный список из main): `await-initialization`, `bitrix-*` (4),
`check-app-exists`, `check-update`, `consume-initial-deep-links`,
`export-debug-logs`, `get-default-server-url`, `get/set-pinch-zoom-enabled`,
`get/set-wsl-config`, `get/set-zoom-factor`, `get-window-*` (4), `install-update`,
`kill-sidecar`, `open-path`, `parse-markdown`, `read-clipboard-image`, `relaunch`,
`resolve-app-path`, `rufp-login/logout/status/plan/...`, `run-desktop-menu-action`,
`run-updater`, `set-background-color`, `set-titlebar`, `show-item-in-folder`,
`show-window`, `store-get/set/delete/keys/length/clear`.

Важно: обработчика «install-cli» в приложении НЕТ — CLI в PATH не устанавливается,
`resources/cli/rufp.exe` просто лежит в ресурсах. AppStream-файл
`ai.rufp.desktop.metainfo.xml` — только метаданные для Linux/Flatpak.

## 3. Как распаковать образец (скрипты проверены, Node.js v24 есть в системе)

1. Распаковать NSIS: `& "C:\Program Files\7-Zip\7z.exe" x rufp-desktop-win-x64.exe -o<tmp>\extract`
   → внутри `app-64.7z` → распаковать его же 7z в `extract\app`.
2. Asar: `extract\app\resources\app.asar`. Формат заголовка (проверено):
   - u32@0 = 4, u32@4 = headerSize (5 935 904), u32@8 = 5 935 900, u32@12 = длина JSON (5 935 893)
   - JSON-строка с offset **16**, данные файлов с offset **5935912** (`DATA_OFFSET`)
3. Прочитать заголовок и извлечь файлы можно node-скриптом (fs.readSync по offset
   из JSON: `DATA_OFFSET + Number(entry.offset)`, размер `entry.size`).
   Внимание: JSON сохранять в UTF-8 **без BOM**, иначе `JSON.parse` падает.
4. Разобрано и прочитано: `out/main/index.js` (~1 МБ, весь main-процесс),
   `out/main/sidecar.js` (utilityProcess + SQLite/drizzle + recovery),
   `out/preload/index.js` (экспортирует `window.api`), `out/renderer/index.html` (Vite SPA).

## 4. План сборки аналога

### Этап 0. Фундамент (1 неделя)
- Монорепо (pnpm workspaces): `apps/desktop`, `apps/web`, `apps/server`,
  `packages/engine`, `packages/shared`, `packages/channels`.
- Форк sst/opencode → `packages/engine`; переименовать бренд, настроить сборку
  Bun-CLI (`bun build --compile`) и JS-пакета core для sidecar.

### Этап 1. Десктоп (4–8 недель MVP)
- Electron + electron-vite + React. Схемы `app://` и `asset://` (по образцу `oc://`).
- Sidecar: `utilityProcess.fork`, внутри HTTP-сервер движка + SQLite (drizzle).
- Настройки: electron-store; окно: electron-window-state; логи: electron-log.
- Секреты: `@napi-rs/keyring` + safeStorage (fallback sqlite-v1).
- Обновления: electron-updater + свой сервер (GitHub Releases на старте хватит).
- IPC-контракт повторить по списку из гл. 2 (без Bitrix на старте).

### Этап 2. Сайт и бэкенд (параллельно, 3–6 недель)
- Next.js: лендинг + личный кабинет (NextAuth/Clerk).
- Биллинг: Stripe (мир) или ЮKassa (РФ); тарифы подписки.
- API-шлюз к LLM: выдача ключей, лимиты, учёт токенов (маржа на токенах).
- Телеметрия: свой Sentry (self-hosted) или PostHog.

### Этап 3. Серверное исполнение (после десктопа)
- Тот же движок (`packages/engine`) крутится в облаке как сервис (аналог n8n):
  сессии живут на сервере, клиент — тонкий.
- REST/WebSocket API для клиентов (десктоп и сайт как клиенты к сессиям).
- `packages/channels`: адаптеры каналов — Telegram (bot API) и далее (email, webhooks).
- Развёртывание: Docker-образ, self-host или облако; multi-tenant изоляция сессий.

### Этап 4. Дистрибуция
- Windows: NSIS через electron-builder, EV-сертификат подписи кода (обход SmartScreen).
- macOS: notarization, Apple Developer $99/год. Linux: AppImage/deb/Flatpak.
- Сервер обновлений: свой (как updates.rufp.ru) или_generic (Hazel/GitHub).

## 5. Деньги и расходы

- Клиент сам по себе не монетизируется: зарабатывают на **подписке за доступ к
  модели** (так же устроен RUFP: app.rufp.ru + api.rufp.ru).
- Постоянные: LLM API (главная статья), хостинг/облако, EV-сертификат Windows
  (~$300–500/год), Apple $99/год (нужен, только если решим публиковаться в Mac App Store).
- Ценообразование-ориентир: подписка с лимитами запросов/токенов, тарифы
  free/pro/team.

## 6. Юридические границы

- МОЖНО: код OpenCode (MIT, с сохранением копирайт-уведомлений), свой бренд,
  собственные интеграции.
- НЕЛЬЗЯ: бренд/логотипы RUFP, их бинарник `rufp.exe`, их API/бэкенд,
  интеграция с их Bitrix MCP, их сервер обновлений.

## Вне текущего объёма (решение пользователя)

- iOS/Android-приложения — не нужны, пока не попросит пользователь.
- Интеграция с Bitrix (MCP-пакет по образцу RUFP) — не нужна.
- Если объём вернут: мобильное = тонкий клиент к сессии на десктопе/сервере
  (REST/WebSocket), Bitrix MCP — отдельный workspace-пакет.

## 7. Статус исследования (что уже проверено, чтобы не повторять)

- [x] Инсталлятор распакован, asar-заголовок прочитан корректно (offset 16 / data 5935912)
- [x] package.json корня asar: `@rufp/desktop` 2.0.38, electron-vite структура
- [x] main/index.js: fork sidecar, схемы, privileged schemes, все IPC-каналы
- [x] sidecar.js: utilityProcess, SQLite/drizzle, database-recovery
- [x] preload: window.api; renderer: Vite SPA (Shiki/KaTeX/JetBrains Mono)
- [x] keyring-логика (keyring-v1/sqlite-v1, safeStorage), updater-обработчики
- [x] install-cli отсутствует; metainfo.xml — только Flatpak-метаданные
- [ ] Не разобрано (не критично): renderer JS-бандл (SPA-логика), содержимое движка OpenCode (берём из GitHub, не из asar)

## 8. Первые шаги в новом проекте

1. Скопировать в проект этот файл и образец `rufp-desktop-win-x64.exe`.
2. `git init`, создать монорепо (см. Этап 0).
3. Форк OpenCode: https://github.com/sst/opencode (MIT) — изучить структуру
   (`packages/opencode` — движок, TUI; SDK генерируется из OpenAPI).
4. Скелет Electron-приложения по стеку из гл. 2.
