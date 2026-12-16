# Аудит архитектуры, конкурентности и алгоритмической сложности

Дата: 2026-12-16. Объект: pnpm-монорепозиторий `milutti` (Electron + React + TypeScript).

## 0. Прогресс доработки (ветка `dev/milutti-refactor`)

| Пункт | Статус | Реализация |
|---|---|---|
| Этап 0 миграции — тесты | ✅ | `vitest` + `tests/pure.test.ts` (10 тестов: `chooseAutoModel`, `assessComplexity`, `buildFallbackChain`, `normalizeBrowserUrl`), `pnpm test` |
| 1. Регулируемая ширина левой панели | ✅ | Drag-handle в `App.tsx`, `SIDEBAR_MIN/MAX`, сохранение в `localStorage` |
| 2. Встроенный браузер | ✅ | IPC `browser:*` + нативный `WebContentsView` в `main`. Трёхпанельный.layout: слева меню (220–560 px), посередине чат, справа браузер (320–900 px). Обе боковые панели тянутся мышью, ширина сохраняется в `localStorage` |
| 3. Перенос длинных ссылок | ✅ | `components/RichText.tsx`: `overflowWrap: anywhere` + кликабельные URL → встроенный браузер |
| 4. Прерывание генерации и отправка дополнения | ✅ | `interruptAndSend()` (Ctrl+Enter / кнопка «Прервать и отправить»), ожидание снятия busy с таймаутом 8 с |
| 5. Стоп автопрокрутки при ручном скролле | ✅ | `autoScrollRef`, `onScroll`, кнопка «↓» возврата к последнему сообщению |
| 6. Видимость сообщений в очереди | ✅ | `ChatEntry.queued`, бейдж «в очереди», снимается при отправке/получении ответа |
| 7. Несколько чатов одновременно | ✅ | Занятость по сессиям (`busyBySessionRef`, `sessionBusy`) вместо глобального `busy`; сообщения фоновых сессий не попадают в активный чат |
| Индикатор «Думаю…» + мысли | ✅ | `SessionEvent` типа `reasoning` из `message.part.updated` (opencode), отображение в `TypingIndicator` с авто-скобкой и сбросом на новом шаге |
| Этап 4. Supervisor движка | ✅ | `engine.onCrash()` при неожиданом `exit` дочернего процесса; в main — перезапуск с экспоненциальной задержкой (до 30 с), сброс попыток после успеха, запрет при выходе из приложения |
| Этап 5. Персистентность | ✅ | `atomicWriteJson()` (tmp + `rename`), обёртка `{ schemaVersion, settings/projects }`, чтение legacy-формата через `readVersioned()`; тесты на чтение обёртки |
| Этап 3. Delta-протокол | ✅ | События `message-start`/`message-delta`/`message-end`: движок шлёт только приращение, renderer дописывает в найденную запись; финальная санитизация markdown один раз на `message-end` |
| Индикатор «Думаю…» | ✅ (исправлено) | Движок слушал несуществующие `session.execution.*`; переведено на реальные V2-события `session.status` / `session.idle`, `switch` типизирован `V2Event['type']` (опечатки ловит TS). Размышления читаются из `ev.data.part` и `session.next.reasoning.*`. Тесты на включение/выключение busy и накопление мыслей |
| UX: поиск и экспорт | ✅ | Поиск по заголовкам чатов в сайдбаре; выгрузка текущей переписки в Markdown кнопкой в шапке чата |

Проверки: `pnpm typecheck`, `pnpm test`, `pnpm --filter @milutti/desktop build` — проходят.

## 1. Карта текущей архитектуры

| Слой | Файлы | Роль |
|---|---|---|
| `packages/shared` | `src/index.ts` (394 стр.) | Контракты IPC (`IPC`, `IpcApi`), конфигурация провайдеров, `assessComplexity`, `buildFallbackChain`, типовые настройки |
| `packages/engine` | `src/index.ts` (~1290 стр.) | Обёртка над `@opencode/cli`: поиск бинарника, выбор порта, spawn HTTP-сервера, SSE-подписка на события, remap в `SessionEvent`, fallback-политика |
| `apps/desktop/main` | `src/main/index.ts` (~670 стр.) | IPC-хендлеры, JSON-персистентность настроек/проектов, меню, автозапуск, updater, транскрибация |
| `apps/desktop/preload` | `src/preload/index.ts` | `contextBridge` — тонкая прокси-обёртка над `ipcRenderer.invoke`/`on` |
| `apps/desktop/renderer` | `src/renderer/src/App.tsx` (~2840 стр.) | Всё состояние UI (40+ `useState`), обработка событий, очередь отправки, бизнес-логика, вся вёрстка |

**Процессы и потоки:** main (Node.js event loop + libuv thread pool для файлового I/O), renderer (Chromium event loop), дочерний процесс `opencode serve` (отдельный Node-процесс с HTTP/SSE). `Worker threads` не используются — и это обоснованно: узкое место в сетевом I/O и рендере, а не в CPU (см. §3).

## 2. Найденные проблемы и что исправлено

| # | Уровень | Проблема | Статус |
|---|---|---|---|
| 1 | CRITICAL | `start()`/`stop()` движка — check-then-act над `currentState`. Параллельные `engine:start`, `settings:save` и `before-quit` могли породить два сервера или выполнить `stop` между `stop`/`start` | ✅ Исправлено: `AsyncMutex`, `startLocked`/`stopLocked` |
| 2 | CRITICAL | Старый `pumpEvents` в `finally` обнулял общий `streamAbort`, перезаписанный новым запуском → движок «оживал» без потока событий | ✅ Исправлено: свой `AbortController` на pump + ожидание завершения с таймаутом 2 с |
| 3 | HIGH | `fallbackIndex` был общим для всех сессий — fallback в чате A сбивал цепочку в чате B | ✅ Исправлено: `fallbackCursorBySession`, сброс на новой отправке |
| 4 | HIGH | `saveSettings`/`saveProjects` — read-modify-write без сериализации: два параллельных `settings:save` теряли `apiKeys` друг друга | ✅ Исправлено: очереди `settingsWrites` / `projectsWrites` |
| 5 | HIGH | `send()` при ошибке IPC оставлял `busyRef.current === true`; движок не шлёт `status=false`, поэтому очередь навсегда залипала | ✅ Исправлено: сброс флага и запуск `drainRef` в `catch` |
| 6 | MEDIUM | Сборка Streaming-сообщения: `order.includes()` и `join()` на каждой дельте → O(n²) | ✅ Частично: `Set` для проверки + инкрементальный `prefix`/`tail` кэш |
| 7 | MEDIUM | `Map<string, TrackedMessage>` росла без ограничений | ✅ Исправлено: FIFO-вытеснение, лимит 2000 |
| 8 | MEDIUM | Блок сборки `configContent` в `spawnServer` дублировался (второй проход перезаписывал поля) | ✅ Исправлено |
| 9 | MEDIUM | `waitForServer`: `setInterval` опроса не гасился в `settle()`, буфер stdout/stderr неограничен | ✅ Исправлено: очистка таймера, буфер ≤16 КБ |
| 10 | MEDIUM | `App.tsx` — монолит на ~3000 строк, смешение состояния, эффектов и вёрстки | ⚠️ Частично: вынесены иконки (`components/Icons.tsx`) и чистая политика выбора модели (`lib/modelSelection.ts`). Полный раздел — этап 2 миграции |
| 11 | LOW | `stripMarkdownEmphasis()` применяется ко всему тексту на каждой дельте → O(n²) по объёму полезной нагрузки | ⚠️ Осталось: решается переходом на delta-события (этап 3) |
| 12 | LOW | `getFreePort()` — классический TOCTOU между `close()` и `spawn()` | ⚠️ Осталось: вероятность низкая, решение — повтор при `EADDRINUSE` |
| 13 | LOW | Аудио передаётся через `contextBridge` как `ArrayBuffer` (копирование при structured clone) | ⚠️ Осталось: transferable `Uint8Array` (этап 4) |
| 14 | LOW | `ThemeSet` каждый раз пересобирает меню приложения | ⚠️ Осталось: тривиально, влияет только на синхронизацию чекбокса |

## 3. Оценка многопоточности и конкурентности

### Что уже хорошо
- Тяжёлая работа с LLM вынесена в отдельный процесс `opencode serve` — main process не блокируется генерацией.
- Файловый I/O (`fs/promises`) идёт через libuv thread pool, а не в JS-потоке.
- SSE-поток потребляется через `for await`, backpressure не теряется.

### Потенциальные узкие места
1. **Main process — одна нить JS.** Любая синхронная работа (JSON.stringify конфигурации, regex-прогон по длинному тексту ответа, ~14 регулярок `HARD_SIGNALS`) задерживает обработку всех IPC-запросов. Сейчас это единицы миллисекунд и на практике не критично; профилировать перед введением `worker_threads`.
2. **Renderer — O(n²) ре-рендер.** На каждое `message`-событие `setChat` копирует массив и делает `findIndex`; при ответе в 500–1000 дельт и 100+ записях это заметно. Решение — `useReducer`/zustand + индекс `Map<messageId, index>` (этап 2) и дельта-протокол (этап 3).
3. **Глобальный `busyRef`.** Флаг блокировки ввода один на всё приложение, хотя busy-статусы приходят per-session. При отправке в две сессии concurrently UI ведёт себя некорректно. Требуется `Record<sessionId, boolean>` в сторе (этап 2).
4. **События от всех сессий в активный чат.** `engine.onEvent` шлёт событие во все окна, а renderer применяет `message`-события к `chat` активной сессии без проверки `event.sessionId === activeId`. Если другая сессия отвечает фоново, её текст попадёт в текущий чат. Требуется фильтрация по `activeId` (этап 2).
5. **Fire-and-forget `handleRateLimit`.** Повторная отправка после fallback запускается через `void ...` и не отменяется при `stop()`/`interruptSession()`. Нужна привязка к `AbortSignal` сессии (этап 4).

**Вывод:** реальной многопоточности (data races на общих структурах) в JS-коде нет —event loop сериализует выполнение. Все найденные дефекты — это *логические* гонки асинхронных операций (await между чтением и записью состояния). Исправленные места закрывают критичные из них.

## 4. Сложность алгоритмов

| Путь | Было | Стало | Комментарий |
|---|---|---|---|
| Сборка streaming-сообщения | O(n²): `includes` + `join` на каждую дельту | O(1) на дельту для `tail`, O(1) проверка части через `Set` | `stripMarkdownEmphasis` всё ещё O(n) на дельту |
| `fetchMessages` | O(m log m + Σ len) | без измен. | sort + dedupe соседних; лимит 200 сообщений |
| `waitForServer` | O(output) на чанк, буфер без границ | O(16 КБ) буфер, опрос 500 мс | — |
| `findBinaryPath` | O(anchors × 10 × markers), константа ~50 `stat` | без измен. | выполняется на старте, не в hot path |
| `assessComplexity` | O(14) регулярок | без измен. | константа, вызывается на отправку |
| `headerModels` | O(s × d) | без измен. | s,d — единицы, несущественно |
| `setChat` в renderer | O(n) копия + O(n) `findIndex` на событие | без измен. | этап 2: индекс `Map` |
| `settings/projects` load | O(1) кэш | без измен. | запись теперь сериализована |

Отдельно: `stripMarkdownEmphasis` использует регулярку с backreference `([^*]*?\S)\1` — на обычных сообщениях линейна, но на длинной строке с большим числом `*` возможен рост. Эту функцию стоит заменить на конечный автомат при переходе на delta-протокол.

## 5. Внесённые изменения

```
packages/engine/src/index.ts
  + AsyncMutex, сериализация start/stop
  + AbortController-владение pump + ожидание с таймаутом
  + fallbackCursorBySession вместо глобального fallbackIndex
  + Set/prefix/tail кэш сборки сообщений, лимит 2000 записей
  + устранено дублирование configContent
  + очистка poll-таймера, ограничение буфера логов 16 КБ

apps/desktop/src/main/index.ts
  + createWriteQueue: settingsWrites / projectsWrites
  + read-modify-write проектов выполняется внутри очереди

apps/desktop/src/renderer/src/...
  + lib/modelSelection.ts — чистая политика chooseAutoModel()
  + components/Icons.tsx — 14 презентационных иконок
  + сброс busyRef и запуск дренажа очереди при ошибке отправки
```

Правки наложены поверх существующих незакоммиченных изменений пользователя (голосовой ввод, `updatedAt` у сессий) — они сохранены.

**Проверка:** `pnpm typecheck` — зелёный; `pnpm --filter @milutti/desktop build` — успешно (main 719 КБ, renderer 331 КБ).

## 6. План миграции

### Этап 0. Baseline и тесты (1–2 дня)
- vitest в `packages/shared`, `packages/engine`, renderer.
- Юнит-тесты: `chooseAutoModel`, `normalizeSettings`, `stripMarkdownEmphasis`, `assessComplexity`, remap событий.
- Конкурентные тесты мьютекса: параллельные `start()`/`stop()`, имитация ошибки IPC.
- **Критерий:** покрытие ≥60 % чистой логики, все новые тесты зелёные до рефакторинга UI.

### Этап 1. Типизированный IPC-контракт (2–3 дня)
- Одна карта `IpcContract: { [channel]: { req, res } }` в `shared` вместо дублирования `IPC` + `IpcApi`.
- `registerHandler<K extends keyof IpcContract>()` на main, типизированный `invoke<K>` в preload.
- Валидация границы (`zod`/`valibot`) для данных от renderer.
- Версионирование каналов (`v2:session:send`) для безопасной эволюции протокола.
- **Критерий:** ни одного `any` в main/preload; несовпадение типов контракта не компилируется.

### Этап 2. Разделение состояния renderer (3–5 дней)
- `useReducer` или zustand с slices: `session`, `chat`, `settings`, `projects`, `ui`.
- Чистый `applySessionEvent(state, event)` reducer; фильтрация событий по `activeId`/`sessionId`.
- `Record<sessionId, boolean>` вместо глобального `busyRef`.
- Chat как `Map<messageId, entry>` + order-массив → O(1) обновление дельты.
- Вынести `SettingsView`, `UpdateBanner`, `Sidebar` в `components/`; целевой размер `App.tsx` < 400 строк.
- **Критерий:** React Profiler не показывает ре-рендер сайдбара на каждую дельту; `App.tsx` < 400 строк.

### Этап 3. Delta-протокол событий (2–3 дня)
- `SessionEvent`: `message-start` / `message-delta` / `message-end` вместо полного текста в каждом `message`.
- Движок шлёт только приращение; renderer делает `entry.content += delta` за O(1).
- Отдельная санитизация markdown-разметки на `message-end` (один проход на сообщение).
- Хранение legacy-событий на время перехода (feature flag).
- **Критерий:** замер CPU/байт на ответе 1000 токенов; время обработки дельты не растёт с длиной ответа.

### Этап 4. Надёжность процессов (3–5 дней)
- Supervisor для дочернего процесса: автоперезапуск с backoff, восстановление подписки и состояния сессий.
- Привязка fallback/повторных отправок к `AbortSignal` сессии.
- Передача аудио как transferable (`Uint8Array.buffer`), а не копия через `contextBridge`.
- Оценка `utilityProcess` для спавна/парсинга логов только если профилирование покажет блокировки main.
- **Критерий:** main event loop lag < 50 мс под нагрузкой; движок восстанавливается после `kill` дочернего процесса.

### Этап 5. Персистентность и схема конфигурации (2 дня)
- Версионированные схемы settings/projects с миграциями (`schemaVersion`).
- Атомарная запись: tmp-файл + `rename`, чтобы исключить битые JSON при падении.
- **Критерий:** при имитации падения во время записи конфигурация читается и мигрируется.

## 7. Риски и откат

- Изменения этапов 1–3 затрагивают IPC-контракт — держим обратную совместимость до полного перехода, откат — по feature flag.
- Разделение стора (этап 2) — самый рискованный шаг: делать перепиской одного slice за раз с прогоном e2e (создание чата → отправка → ответ → fallback → смена провайдера).
- Все правки из §5 изолированы отдельным коммитом до начала миграции; при необходимости отката — `git revert` одного коммита.
