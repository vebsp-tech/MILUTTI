# Свой Codex

Открытый аналог RUFP Desktop — кодинг-агент с подпиской на базе движка OpenCode (`sst/opencode`, MIT).

**Направления:** Windows, macOS, Linux + серверное исполнение (облако как n8n, к которому подключаются каналы — Telegram и другие). iOS/Android и интеграция с Bitrix в текущий объём не входят.

## Структура монорепо

```
.
├── apps/
│   ├── desktop/         # Electron-оболочка (electron-vite + React)
│   ├── server/          # Серверное исполнение движка (облако, API) — план
│   └── web/             # Сайт и личный кабинет — план
├── packages/
│   ├── shared/          # Общие типы и IPC/API-контракт
│   ├── channels/        # Адаптеры каналов (Telegram и др.) — план
│   └── engine/          # Форк/интеграция движка OpenCode (placeholder)
├── ANALOG-PLAN.md       # Мастер-план проекта
└── pnpm-workspace.yaml
```

## Требования

- Node.js >= 20
- pnpm >= 9

## Быстрый старт

```bash
pnpm install
pnpm dev        # запуск desktop-приложения в dev-режиме
pnpm build      # сборка всех пакетов
```

После `pnpm install` pnpm может спросить про build-скрипты (`electron`, `esbuild`) — подтвердить один раз: `pnpm approve-builds --all`.

## Статус

Этап 0: скелет монорепо собран и проверен (typecheck, electron-vite build). Далее — форк OpenCode в `packages/engine` (см. ANALOG-PLAN.md, Этап 0).
