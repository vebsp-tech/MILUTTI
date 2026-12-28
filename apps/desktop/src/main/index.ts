import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, session, shell, WebContentsView } from 'electron'
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { basename, join } from 'path'
import { tmpdir } from 'os'
import { spawn, execFile, execFileSync, type ChildProcess } from 'child_process'
import { promisify } from 'util'
import net from 'net'
import {
  IPC,
  DEFAULT_SETTINGS,
  FONT_OPTIONS,
  FALLBACK_CHAIN,
  PROVIDER_INFO,
  SOCIAL_NETWORKS,
  buildFallbackChain,
  adminFallbackChain,
  defaultModelForProvider,
  isFreeModel,
  type AppSettings,
  type AutomationMode,
  type BillingMode,
  type ModelInfo,
   type ModelsFetchResult,
  type ProjectInfo,
  type ProviderId,
  type SocialNetworkId,
  type SettingsSaveResult,
  type QuestionEvent,
  type MediaImageRequest,
  type MediaImageResult,
  type MediaVideoRequest,
  type MediaVideoTask,
  type MediaSaveRequest,
  type MediaSaveResult,
  type MediaLoadRequest,
  type MediaFetchRequest,
  type MediaFetchResult,
  type FileLoadRequest,
  type BannerConfig,
  type BannerPlaceProductRequest,
  type BannerInpaintRequest,
  type BannerCutProductRequest,
  BANNER_INPAINT_MODEL,
  bannerEditSize,
  parseBannerSize,
  type BannerResult,
  type BrowserBounds,
  type BrowserState,
  normalizeBrowserUrl,
  readVersioned,
  PERSISTENCE_SCHEMA_VERSION
} from '@milutti/shared'
import { OpencodeEngine, parseModelRef } from '@milutti/engine'
import { checkForUpdates, downloadUpdate, initUpdater, installUpdate } from './updater'
import * as account from './account'
import { startBrowserBridge, type BrowserBridgeControl } from './browserBridge'

try {
  process.loadEnvFile(join(process.cwd(), '.env'))
} catch {
  try {
    process.loadEnvFile(join(process.cwd(), '..', '..', '.env'))
  } catch {
    /* .env is optional */
  }
}

const engine = new OpencodeEngine()

/** Токен аккаунта: через него создаётся шлюз для платного режима. */
let accountToken = ''
const GATEWAY_API_ROOT = (process.env.MILUTTI_API_ROOT_URL ?? 'http://127.0.0.1:4014/api/v1').replace(/\/+$/, '')
const GATEWAY_LLM_URL = `${GATEWAY_API_ROOT}/llm`

// ── Сервер аккаунтов: поднимаем сами, чтобы баланс всегда грузился ──
let accountServerChild: ChildProcess | undefined

function isPortOpen(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (open: boolean): void => {
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(700)
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
    socket.once('timeout', () => done(false))
  })
}

function findServerScript(): string | undefined {
  const candidates = [
    join(process.cwd(), 'apps', 'server', 'src', 'index.mjs'),
    join(process.cwd(), '..', '..', 'apps', 'server', 'src', 'index.mjs'),
    join(__dirname, '..', '..', '..', '..', 'apps', 'server', 'src', 'index.mjs'),
    join(__dirname, '..', '..', 'apps', 'server', 'src', 'index.mjs')
  ]
  return candidates.find((path) => existsSync(path))
}

async function ensureAccountServer(): Promise<void> {
  // Уже поднят вручную или другим экземпляром — не трогаем и не убиваем при выходе.
  if (await isPortOpen(4014)) return
  const script = findServerScript()
  if (!script) return // упакованная сборка: сервер разворачивается отдельно

  const child = spawn(process.execPath, [script], {
    cwd: join(script, '..', '..'),
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  accountServerChild = child
  const prefix = (chunk: Buffer): void => {
    process.stdout.write(`[server] ${String(chunk)}`)
  }
  child.stdout?.on('data', prefix)
  child.stderr?.on('data', prefix)
  child.once('exit', () => {
    if (accountServerChild === child) accountServerChild = undefined
  })

  for (let i = 0; i < 25; i++) {
    if (await isPortOpen(4014)) {
      console.log('[server] сервер аккаунтов запущен автоматически')
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 120))
  }
  console.warn('[server] не поднялся за 3 секунды — проверь логи выше')
}

function stopAccountServer(): void {
  const child = accountServerChild
  if (!child || child.killed) return
  accountServerChild = undefined
  child.kill()
}

// ── Supervisor: автоперезапуск движка после падения дочернего процесса ──
type EngineStartOptions = Parameters<OpencodeEngine['start']>[0]
let lastEngineOptions: EngineStartOptions | undefined
let restartTimer: ReturnType<typeof setTimeout> | undefined
let restartAttempts = 0
let isQuitting = false

function rememberEngineOptions(options: EngineStartOptions): void {
  lastEngineOptions = options
}

function scheduleEngineRestart(): void {
  if (isQuitting || restartTimer || !lastEngineOptions) return
  const delay = Math.min(30_000, 1000 * 2 ** restartAttempts)
  restartAttempts += 1
  restartTimer = setTimeout(() => {
    restartTimer = undefined
    void (async () => {
      if (isQuitting || !lastEngineOptions) return
      try {
        await engine.start(lastEngineOptions)
        applyFallbackChain(await loadSettings())
        restartAttempts = 0
        console.log('[engine] restarted after crash')
      } catch (err) {
        console.error('[engine] restart after crash failed:', err)
        scheduleEngineRestart()
      }
    })()
  }, delay)
}

engine.onCrash(() => scheduleEngineRestart())

type ThemeMode = 'light' | 'dark'

let themeMode: ThemeMode = (process.env.MILUTTI_THEME as ThemeMode) === 'dark' ? 'dark' : 'light'

function getTheme(): ThemeMode {
  return themeMode
}

function setTheme(mode: ThemeMode): void {
  themeMode = mode
}

function engineStatusPayload(): { state: string; port?: number } {
  const status = engine.status()
  return { state: status.state, port: status.port }
}

/**
 * Очередь для операций read-modify-write над персистентным состоянием.
 * IPC-хендлеры вызываются параллельно: без очереди два settings:save могут
 * прочитать один и тот же settingsCache и потерять apiKeys друг друга.
 */
function createWriteQueue() {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const result: Promise<T> = tail.then(task, task)
      tail = result.then(
        () => undefined,
        () => undefined
      )
      return result
    }
  }
}

const settingsWrites = createWriteQueue()
const projectsWrites = createWriteQueue()

/**
 * Атомарная запись JSON: сначала tmp-файл, затем rename. Если процесс упадёт
 * посередине, основной файл останется прежним и читаемым.
 */
async function atomicWriteJson(file: string, data: unknown): Promise<void> {
  const dir = app.getPath('userData')
  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `.${basename(file)}.tmp-${process.pid}-${Date.now()}`)
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
  try {
    await rename(tmp, file)
  } catch (err) {
    await writeFile(file, JSON.stringify(data, null, 2), 'utf8').catch(() => {})
    throw err
  }
}

interface ProjectStore {
  projects: ProjectInfo[]
}

function projectsFile(): string {
  return join(app.getPath('userData'), 'projects.json')
}

let projectsCache: ProjectInfo[] | undefined

async function loadProjects(): Promise<ProjectInfo[]> {
  if (projectsCache) return projectsCache
  try {
    const raw = await readFile(projectsFile(), 'utf8')
    const parsed = JSON.parse(raw) as ProjectStore
    const versioned = readVersioned<ProjectInfo[]>(parsed, 'projects')
    projectsCache = versioned ?? (Array.isArray(parsed.projects) ? parsed.projects : [])
  } catch {
    projectsCache = []
  }
  return projectsCache
}

/** Низкоуровневая запись. Вызывать только внутри projectsWrites.run(). */
async function saveProjects(list: ProjectInfo[]): Promise<void> {
  projectsCache = list
  await atomicWriteJson(projectsFile(), {
    schemaVersion: PERSISTENCE_SCHEMA_VERSION,
    projects: list
  })
}

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

/** Папка «Медиа» в проекте; без проекта — каталог данных приложения. */
function mediaDir(projectPath?: string): string {
  return join(projectPath ?? app.getPath('userData'), projectPath ? 'Медиа' : 'media')
}

/** Путь к файлу строго внутри каталога медиа — защита от обхода каталога. */
function mediaFile(path: string, projectPath?: string): string {
  if (!/^[a-zA-Z0-9_.-]+$/.test(path) || path.includes('..')) {
    throw new Error('Некорректный путь к медиа')
  }
  return join(mediaDir(projectPath), path)
}

function mediaMime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase()
  const imageTypes: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    avif: 'image/avif'
  }
  if (ext && imageTypes[ext]) return imageTypes[ext]
  if (ext === 'mp4') return 'video/mp4'
  if (ext === 'webm') return 'video/webm'
  if (ext === 'mov') return 'video/quicktime'
  return 'application/octet-stream'
}

const LEGACY_USER_DATA_DIR = join(app.getPath('appData'), '@svoy', 'desktop')

async function migrateLegacyUserData(): Promise<void> {
  const newDir = app.getPath('userData')
  if (LEGACY_USER_DATA_DIR === newDir || !existsSync(LEGACY_USER_DATA_DIR)) return
  try {
    await mkdir(newDir, { recursive: true })
    const entries = await readdir(LEGACY_USER_DATA_DIR)
    for (const name of entries) {
      const from = join(LEGACY_USER_DATA_DIR, name)
      const to = join(newDir, name)
      if (existsSync(to)) continue
      try {
        await copyFile(from, to)
      } catch {
        /* стараемся обработать каждый файл по отдельности */
      }
    }
  } catch {
    /* старый каталог недоступен — мигрировать нечего */
  }
}

let settingsCache: AppSettings | undefined

function normalizeAccentColor(value: unknown): string {
  if (typeof value === 'string') {
    const m = /^#([0-9a-f]{6})$/i.exec(value.trim())
    if (m) return `#${m[1].toLowerCase()}`
  }
  return DEFAULT_SETTINGS.accentColor
}

/** PRO-режим доступен только владельцу — по маркеру суперадмина. */
function isSuperAdminActive(): boolean {
  return (
    process.env.MILUTTI_SUPER_ADMIN === '1' ||
    existsSync(join(app.getPath('userData'), 'super-admin'))
  )
}

function normalizeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  // Старые сохранённые бесплатные модели больше не дефолт: переводим их
  // на hy4-flash. Сам провайдер OpenCode остаётся доступным в списке.
  const legacyFreeModel =
    typeof raw?.model === 'string' && isFreeModel('opencode', raw.model.trim())
  const parsedProvider: ProviderId = legacyFreeModel
    ? 'proxyapi'
    : raw?.provider && raw.provider in PROVIDER_INFO ? raw.provider : DEFAULT_SETTINGS.provider
  // Даже если кто-то вручную написал vipMode в settings.json — без маркера
  // суперадмина он игнорируется, биллинг Milutti остаётся включённым.
  const vipMode = raw?.vipMode === true && isSuperAdminActive()
  // Бесплатного режима больше нет: даже старые настройки с billing:'free'
  // и legacy-полем mode принудительно переводятся на Milutti.
  const billing: BillingMode = 'paid'
  // Ручного выбора моделей больше нет: бесплатные модели переключаются сами.
  const automation: AutomationMode = 'auto'
  // Платный режим работает только на hy4-flash через ProxyAPI, выбор модели недоступен.
  const provider: ProviderId = billing === 'paid' && !vipMode ? 'proxyapi' : parsedProvider
  const meta = PROVIDER_INFO[provider]
  const storedKeys: Partial<Record<ProviderId, string>> = {}
  const rawKeys = raw?.apiKeys
  if (rawKeys && typeof rawKeys === 'object') {
    for (const id of Object.keys(PROVIDER_INFO) as ProviderId[]) {
      const k = rawKeys[id]
      if (typeof k === 'string' && k.trim()) storedKeys[id] = k.trim()
    }
  }
  const legacyKey = typeof raw?.apiKey === 'string' ? raw.apiKey.trim() : ''
  if (legacyKey && !storedKeys[provider]) storedKeys[provider] = legacyKey
  for (const id of Object.keys(PROVIDER_INFO) as ProviderId[]) {
    const envName = PROVIDER_INFO[id].envKey
    if (!storedKeys[id] && process.env[envName]) storedKeys[id] = process.env[envName] as string
  }
  const socialKeys: Partial<Record<SocialNetworkId, string>> = {}
  const rawSocial = raw?.socialKeys
  if (rawSocial && typeof rawSocial === 'object') {
    for (const id of Object.keys(SOCIAL_NETWORKS) as SocialNetworkId[]) {
      const k = rawSocial[id]
      if (typeof k === 'string' && k.trim()) socialKeys[id] = k.trim()
    }
  }
  const model =
    billing === 'paid' && !vipMode
      ? PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0]
      : legacyFreeModel
        ? PROVIDER_INFO.proxyapi.chainModel ?? DEFAULT_SETTINGS.model
        : typeof raw?.model === 'string' && raw.model.trim()
          ? raw.model.trim()
          : defaultModelForProvider(provider)
  // Прокси — только PRO-режим; в обычном трафик идёт напрямую через Milutti.
  const proxyUrl = vipMode && typeof raw?.proxyUrl === 'string' ? raw.proxyUrl.trim() : ''
  const launchOnStartup = raw?.launchOnStartup === true
  const accentColor = normalizeAccentColor(raw?.accentColor)
  // Шрифт сохраняем как есть: список системных гарнитур зависит от компьютера,
  // и жёсткий whitelist откатывал бы любой нестандартный шрифт к дефолту.
  const fontFamily =
    typeof raw?.fontFamily === 'string' && raw.fontFamily.trim()
      ? raw.fontFamily.trim()
      : DEFAULT_SETTINGS.fontFamily
  const fontSize =
    typeof raw?.fontSize === 'number' && raw.fontSize >= 11 && raw.fontSize <= 22
      ? Math.round(raw.fontSize)
      : DEFAULT_SETTINGS.fontSize
  const activeKey = storedKeys[provider] ?? ''
  // Бесплатные модели OpenCode (big-pickle, *-free) работают без ключа —
  // иначе normalizeSettings откатывал бы их на meta.models[0].
  const needKey = meta.envKey !== '' && !isFreeModel(provider, model)
  if (needKey && !activeKey) {
    return {
      provider,
      apiKey: '',
      model: meta.models[0] ?? DEFAULT_SETTINGS.model,
      proxyUrl,
      billing,
      automation,
      launchOnStartup,
      accentColor,
      fontFamily,
      fontSize,
      apiKeys: storedKeys,
      socialKeys,
      vipMode
    }
  }
  return { provider, apiKey: activeKey, model, proxyUrl, billing, automation, launchOnStartup, accentColor, fontFamily, fontSize, apiKeys: storedKeys, socialKeys, vipMode }
}

function applyLaunchOnStartup(enabled: boolean): void {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: ['--hidden']
  })
}

/**
 * Суперадмин в PRO на бесплатной OpenCode-модели: переводим все сессии,
 * оставшиеся на платном proxyapi, чтобы случайный старый чат не списывал.
 */
async function migratePaidSessionsToFree(targetModel: string): Promise<number> {
  if (!isSuperAdminActive()) return 0
  const ref = parseModelRef(targetModel)
  if (!ref || ref.providerID !== 'opencode' || !isFreeModel('opencode', targetModel)) return 0
  if (engine.state() !== 'running') return 0
  const projects = await loadProjects()
  const dirs = [...new Set([process.cwd(), ...projects.map((p) => p.path).filter(Boolean)])]
  const ids = new Set<string>()
  for (const dir of dirs) {
    try {
      for (const s of await engine.listSessions(dir)) ids.add(s.id)
    } catch {
      /* проект мог быть удалён */
    }
  }
  let migrated = 0
  for (const id of ids) {
    try {
      const current = await engine.getSessionModel(id)
      if (current?.startsWith('proxyapi/')) {
        await engine.switchSessionModel(id, ref)
        migrated++
      }
    } catch {
      /* сессия могла исчезнуть */
    }
  }
  return migrated
}

async function loadSettings(): Promise<AppSettings> {
  if (settingsCache) return settingsCache
  try {
    const raw = (await readFile(settingsFile(), 'utf8')).replace(/^\uFEFF/, '')
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    settingsCache = normalizeSettings(
      readVersioned<Partial<AppSettings>>(parsed, 'settings') ?? parsed
    )
  } catch {
    settingsCache = normalizeSettings(undefined)
  }
  return settingsCache
}

function saveSettings(next: AppSettings): Promise<AppSettings> {
  return settingsWrites.run(async () => {
    const prev = await loadSettings()
    const incoming: AppSettings = { ...next, apiKeys: { ...prev.apiKeys, ...next.apiKeys } }
    const normalized = normalizeSettings(incoming)
    settingsCache = normalized
    await atomicWriteJson(settingsFile(), {
      schemaVersion: PERSISTENCE_SCHEMA_VERSION,
      settings: normalized
    })
    return normalized
  })
}

async function addProject(): Promise<ProjectInfo | null> {
  const win = BrowserWindow.getAllWindows()[0]
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Выберите папку проекта',
        properties: ['openDirectory'],
        buttonLabel: 'Добавить'
      })
    : await dialog.showOpenDialog({ properties: ['openDirectory'], buttonLabel: 'Добавить' })
  if (result.canceled || result.filePaths.length === 0) return null
  const p = result.filePaths[0]
  return projectsWrites.run(async () => {
    const list = await loadProjects()
    const existing = list.find((x) => x.path === p)
    if (existing) return existing
    const info: ProjectInfo = {
      id: Buffer.from(p).toString('base64url'),
      name: basename(p),
      path: p
    }
    await saveProjects([...list, info])
    return info
  })
}

async function removeProject(id: string): Promise<void> {
  return projectsWrites.run(async () => {
    const list = await loadProjects()
    await saveProjects(list.filter((p) => p.id !== id))
  })
}

async function renameProject(id: string, name: string): Promise<ProjectInfo | null> {
  return projectsWrites.run(async () => {
    const list = await loadProjects()
    const target = list.find((p) => p.id === id)
    if (!target) return null
    const updated = { ...target, name }
    await saveProjects(list.map((p) => (p.id === id ? updated : p)))
    return updated
  })
}

function engineOptionsFromSettings(s: AppSettings): Parameters<OpencodeEngine['start']>[0] {
  const meta = PROVIDER_INFO[s.provider]
  const opts: Parameters<OpencodeEngine['start']>[0] = {
    cwd: process.cwd(),
    // OpenCode грузит `instructions` как пути к файлам, поэтому правила
    // MILUTTI записываются в реальный файл рядом с настройками приложения.
    instructionsFile: join(app.getPath('userData'), 'MILUTTI-INSTRUCTIONS.md')
  }
  const providers: Parameters<OpencodeEngine['start']>[0]['providers'] = []
  const seen = new Set<ProviderId>()
  const push = (id: ProviderId, key: string): void => {
    if (!key || seen.has(id)) return
    seen.add(id)
    const info = PROVIDER_INFO[id]
    providers.push({
      id,
      apiKey: key,
      npm: info.npm,
      envKey: info.envKey,
      baseURL: info.baseURL,
      // В PRO владелец может выбрать любую модель каталога — регистрируем её,
      // иначе движок не знает об identifier'е вне встроенного whitelist.
      models: s.vipMode && id === s.provider && s.model
        ? [...new Set([...info.models, s.model])]
        : info.models
    })
  }
  push(s.provider, s.apiKey || s.apiKeys[s.provider] || '')
  // Суперадмин на бесплатной модели: платный слой должен быть зарегистрирован
  // заранее, иначе последний шаг цепочки не сможет ответить без перезапуска.
  if (s.vipMode && isSuperAdminActive() && s.provider === 'opencode' && isFreeModel('opencode', s.model)) {
    push('proxyapi', s.apiKeys.proxyapi ?? '')
  }
  for (const id of FALLBACK_CHAIN) {
    push(id, s.apiKeys[id] ?? '')
  }
  if (providers.length === 0 && meta.envKey && process.env[meta.envKey]) {
    push(s.provider, process.env[meta.envKey] as string)
  }
  // PRO: работаем напрямую со своими ключами, аккаунт Milutti не подменяем.
  if (accountToken && s.billing === 'paid' && !s.vipMode) {
    const index = providers.findIndex((item) => item.id === 'proxyapi')
    if (index >= 0) {
      providers[index] = { ...providers[index], apiKey: accountToken, baseURL: GATEWAY_LLM_URL }
    } else {
      push('proxyapi', accountToken)
      const added = providers.findIndex((item) => item.id === 'proxyapi')
      if (added >= 0) providers[added] = { ...providers[added], baseURL: GATEWAY_LLM_URL }
    }
    opts.defaultModel = s.model || PROVIDER_INFO.proxyapi.models[0]
  }
  if (providers.length > 0) {
    opts.providers = providers
    opts.defaultModel = s.model || meta.models[0]
  } else {
    // Всегда задаём модель явно, даже без ключей: иначе OPENCODE_CONFIG_CONTENT
    // не создаётся, встроенный CLI подхватывает свои free-модели и не получает
    // глобальные инструкции MILUTTI (проявлялось на сборке для macOS).
    opts.defaultModel = s.model || defaultModelForProvider(s.provider)
  }
  if (s.proxyUrl) {
    opts.proxyUrl = s.proxyUrl
  } else if (process.env.MILUTTI_PROXY_URL) {
    opts.proxyUrl = process.env.MILUTTI_PROXY_URL
  }
  return opts
}

function applyFallbackChain(s: AppSettings): void {
  // Суперадмин в PRO: три бесплатные модели с 1M контекста, затем платный слой.
  if (s.vipMode && isSuperAdminActive() && s.provider === 'opencode' && isFreeModel('opencode', s.model)) {
    engine.setFallbackChain(adminFallbackChain(), true)
    return
  }
  // В PRO все провайдеры заданы вручную — авто-цепочка не нужна.
  if (s.vipMode) {
    engine.setFallbackChain([], false)
    return
  }
  const chain = s.billing === 'paid' ? [] : buildFallbackChain(s.apiKeys)
  engine.setFallbackChain(chain, s.billing !== 'paid')
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'MILUTTI',
            submenu: [
              { role: 'about' as const, label: 'О программе' },
              { type: 'separator' as const },
              { role: 'hide' as const, label: 'Скрыть' },
              { role: 'hideOthers' as const, label: 'Скрыть остальные' },
              { role: 'unhide' as const, label: 'Показать все' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: 'Выход' }
            ]
          }
        ]
      : []),
    {
      label: 'Файл',
      submenu: [
        isMac ? { role: 'close' as const, label: 'Закрыть окно' } : { role: 'quit' as const, label: 'Выход' }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo' as const, label: 'Отменить' },
        { role: 'redo' as const, label: 'Повторить' },
        { type: 'separator' as const },
        { role: 'cut' as const, label: 'Вырезать' },
        { role: 'copy' as const, label: 'Копировать' },
        { role: 'paste' as const, label: 'Вставить' },
        ...(isMac
          ? [{ role: 'pasteAndMatchStyle' as const, label: 'Вставить с формой' }]
          : []),
        { role: 'delete' as const, label: 'Удалить' },
        { type: 'separator' as const },
        { role: 'selectAll' as const, label: 'Выделить всё' }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'reload' as const, label: 'Перезагрузить' },
        { role: 'forceReload' as const, label: 'Принудительная перезагрузка' },
        { role: 'toggleDevTools' as const, label: 'Инструменты разработчика' },
        { type: 'separator' as const },
        { role: 'resetZoom' as const, label: 'Фактический размер' },
        { role: 'zoomIn' as const, label: 'Увеличить' },
        { role: 'zoomOut' as const, label: 'Уменьшить' },
        { type: 'separator' as const },
        {
          label: 'Тёмная тема',
          type: 'checkbox',
          checked: getTheme() === 'dark',
          click: (item): void => {
            const mode = item.checked ? 'dark' : 'light'
            setTheme(mode)
            for (const win of BrowserWindow.getAllWindows()) {
              win.webContents.send('ui:theme', mode)
            }
          }
        },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const, label: 'Полноэкранный режим' }
      ]
    },
    {
      label: 'Окно',
      submenu: [
        { role: 'minimize' as const, label: 'Свернуть' },
        { role: 'zoom' as const, label: 'Развернуть' },
        ...(isMac
          ? [{ type: 'separator' as const }, { role: 'front' as const, label: 'На передний план' }]
          : [{ type: 'separator' as const }, { role: 'close' as const, label: 'Закрыть' }])
      ]
    },
    {
      role: 'help',
      label: 'Справка',
      submenu: [
        {
          label: 'Проверить обновления',
          click: (): void => {
            void checkForUpdates()
          }
        },
        {
          label: 'О программе MILUTTI',
          click: (): void => {
            const win = BrowserWindow.getAllWindows()[0]
            if (win) {
              void import('electron').then(({ dialog }) =>
                dialog.showMessageBox(win, {
                  type: 'info',
                  title: 'О программе',
                  message: 'MILUTTI',
                  detail: `Версия ${app.getVersion()}`,
                  buttons: ['Закрыть']
                })
              )
            }
          }
        }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function iconPath(): string | undefined {
  const candidates = [
    join(__dirname, '../resources/icon.ico'),
    join(__dirname, '../../resources/icon.ico')
  ]
  const resourcesPath = (process as { resourcesPath?: string }).resourcesPath
  if (typeof resourcesPath === 'string' && resourcesPath) {
    candidates.unshift(join(resourcesPath, 'app-resources/icon.ico'))
  }
  const found = candidates.find((p) => existsSync(p))
  if (!found) console.warn('[main] icon.ico not found, window icon will be default')
  return found
}

const execFileAsync = promisify(execFile)

/** Каталог со скриптами сборки баннеров (dev — resources, сборка — out/resources). */
function bannerResourcesDir(): string {
  const candidates = [
    join(__dirname, '../resources/banner'),
    join(__dirname, '../../resources/banner')
  ]
  const resourcesPath = (process as { resourcesPath?: string }).resourcesPath
  if (typeof resourcesPath === 'string' && resourcesPath) {
    candidates.unshift(join(resourcesPath, 'app-resources/banner'))
  }
  return candidates.find((p) => existsSync(join(p, 'banner.py'))) ?? candidates[0] ?? ''
}

/** Ищем рабочий Python (Windows Store-заглушку пропускаем). */
async function findPython(): Promise<string[]> {
  for (const cmd of ['python', 'python3', 'py']) {
    try {
      await execFileAsync(cmd, ['--version'], { timeout: 5000 })
      return cmd === 'py' ? ['py', '-3'] : [cmd]
    } catch {
      /* пробуем следующий кандидат */
    }
  }
  throw new Error('Не найден Python — он нужен для сборки баннеров')
}

// ── Встроенный браузер (нативный WebContentsView поверх области контента) ──
let browserView: WebContentsView | null = null
let browserUrl = ''
let browserTitle = 'Браузер'
let browserLoading = false
let browserRect: BrowserBounds = { x: 0, y: 0, width: 0, height: 0 }
let browserBridge: BrowserBridgeControl | null = null
const BROWSER_PARTITION = 'persist:milutti-browser'

function browserDownloadsDir(): string {
  return join(app.getPath('userData'), 'browser-reports')
}

function emitBrowserState(): void {
  if (!browserView) return
  const wc = browserView.webContents
  const state: BrowserState = {
    url: browserUrl || wc.getURL(),
    title: browserTitle || wc.getTitle() || 'Браузер',
    loading: browserLoading,
    canBack: wc.navigationHistory.canGoBack(),
    canForward: wc.navigationHistory.canGoForward()
  }
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(IPC.BrowserEvents, { type: 'state', state })
  }
}

function ensureBrowserView(win: BrowserWindow): WebContentsView {
  if (browserView) return browserView
  const browserSession = session.fromPartition(BROWSER_PARTITION)
  const view = new WebContentsView({
    webPreferences: {
      session: browserSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  browserView = view
  win.contentView.addChildView(view)
  view.setVisible(false)

  const wc = view.webContents
  // Выгрузки из встроенного браузера складываем в отдельную папку, чтобы мост
  // мог отдать отчёт агенту без ручного поиска файла в загрузках.
  const downloads = browserDownloadsDir()
  mkdir(downloads, { recursive: true }).catch(() => {})
  browserSession.on('will-download', (_e, item) => {
    const name = basename(item.getFilename() || 'report.txt')
    item.setSavePath(join(downloads, name))
  })
  wc.on('did-start-loading', () => {
    browserLoading = true
    emitBrowserState()
  })
  wc.on('did-stop-loading', () => {
    browserLoading = false
    emitBrowserState()
  })
  wc.on('did-finish-load', () => {
    browserUrl = wc.getURL()
    browserTitle = wc.getTitle() || browserTitle
    browserLoading = false
    emitBrowserState()
  })
  wc.on('did-navigate', (_e, url) => {
    browserUrl = url
    emitBrowserState()
  })
  wc.on('did-navigate-in-page', (_e, url) => {
    browserUrl = url
    emitBrowserState()
  })
  wc.on('page-title-updated', (_e, title) => {
    browserTitle = title
    emitBrowserState()
  })
  wc.on('render-process-gone', () => {
    console.warn('[browser] renderer crashed')
    browserLoading = false
    emitBrowserState()
  })
  // Ссылки с target="_blank" открываем в том же встроенном браузере.
  wc.setWindowOpenHandler(({ url }) => {
    try {
      void wc.loadURL(url)
    } catch (err) {
      console.error('[browser] open failed:', err)
    }
    return { action: 'deny' }
  })
  return view
}

function applyBrowserBounds(): void {
  if (!browserView) return
  browserView.setBounds({
    x: Math.max(0, Math.round(browserRect.x)),
    y: Math.max(0, Math.round(browserRect.y)),
    width: Math.max(1, Math.round(browserRect.width)),
    height: Math.max(1, Math.round(browserRect.height))
  })
}

function createWindow(): void {
  const startHidden = process.argv.includes('--hidden')
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    icon: iconPath(),
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true
    }
  })

  win.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    // clipboard-разрешения нужны для копирования текста из ленты чата на macOS.
    callback(
      permission === 'media' ||
      permission === 'clipboard-read' ||
      permission === 'clipboard-sanitized-write'
    )
  })

  win.once('ready-to-show', () => {
    if (!startHidden) win.show()
  })

  win.on('closed', () => {
    // WebContentsView живёт внутри окна — сбрасываем ссылку, иначе после
    // повторного создания окна мы бы пытались переиспользовать мёртвый view.
    browserView = null
    browserUrl = ''
    browserTitle = 'Браузер'
    browserLoading = false
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  await migrateLegacyUserData()
  await ensureAccountServer()
  try {
    browserBridge = await startBrowserBridge({
      userDataDir: app.getPath('userData'),
      downloadsDir: browserDownloadsDir(),
      getView: () => browserView,
      showBrowser: () => {
        const win = BrowserWindow.getAllWindows()[0]
        if (win) ensureBrowserView(win)
      }
    })
    if (browserBridge) console.log('[browser-bridge] listening on 127.0.0.1:' + browserBridge.port)
  } catch (err) {
    console.error('[browser-bridge] start failed:', err)
  }
  buildMenu()
  initUpdater()

  ipcMain.handle(IPC.Ping, (_e, req: { nonce: number }) => ({
    nonce: req.nonce,
    pong: 'pong',
    ts: Date.now()
  }))

  ipcMain.handle(IPC.EngineStatus, () => engineStatusPayload())
  ipcMain.handle(IPC.EngineStart, async () => {
    if (engine.state() === 'running') return engineStatusPayload()
    try {
      const s = await loadSettings()
      const opts = engineOptionsFromSettings(s)
      rememberEngineOptions(opts)
      await engine.start(opts)
      applyFallbackChain(s)
      restartAttempts = 0
    } catch (err) {
      console.error('[engine] start failed:', err)
    }
    return engineStatusPayload()
  })
  ipcMain.handle(IPC.EngineStop, async () => {
    try {
      await engine.stop()
    } catch (err) {
      console.error('[engine] stop failed:', err)
    }
    return engineStatusPayload()
  })

  ipcMain.handle(IPC.SessionCreate, (_e, title: string, directory?: string) =>
    engine.createSession(title, directory)
  )
  ipcMain.handle(IPC.SessionList, (_e, directory?: string) => engine.listSessions(directory))
  ipcMain.handle(
    IPC.SessionSend,
    async (_e, sessionId: string, content: string, files?: Array<{ uri: string; name?: string }>) => {
      // Вариант А: обычный режим без аккаунта Milutti и без собственного ключа
      // ProxyAPI не должен получать ответы встроенных бесплатных моделей CLI.
      const s = await loadSettings()
      const proOwner = s.vipMode && isSuperAdminActive()
      const hasOwnKey = Boolean((s.apiKeys.proxyapi ?? '').trim())
      if (!proOwner && !accountToken && !hasOwnKey) {
        throw new Error('Войди в аккаунт Milutti, чтобы начать чат — кнопка «Войти» внизу сайдбара.')
      }
      return engine.sendMessage(sessionId, content, files)
    }
  )
  ipcMain.handle(IPC.SessionInterrupt, (_e, sessionId: string) =>
    engine.interruptSession(sessionId)
  )
  ipcMain.handle(
    IPC.SessionRename,
    (_e, sessionId: string, title: string, directory?: string) =>
      engine.renameSession(sessionId, title, directory)
  )
  ipcMain.handle(IPC.SessionMessages, (_e, sessionId: string, directory?: string) =>
    engine.fetchMessages(sessionId, directory)
  )
  ipcMain.handle(IPC.SessionDelete, (_e, sessionId: string) => engine.deleteSession(sessionId))
  ipcMain.handle(IPC.SessionModel, (_e, sessionId: string, model?: string) => {
    if (model === undefined) return engine.getSessionModel(sessionId)
    const ref = parseModelRef(model)
    if (!ref) throw new Error(`invalid model "${model}" (expected "provider/model-id")`)
    return engine.switchSessionModel(sessionId, ref)
  })
  ipcMain.handle(IPC.SessionModelsMigrate, (_e, targetModel: string) =>
    migratePaidSessionsToFree(targetModel)
  )
  ipcMain.handle(IPC.SessionFallbackSet, (_e, chain: string[]) => {
    engine.setFallbackChain(Array.isArray(chain) ? chain : [], chain.length > 0)
  })
  ipcMain.handle(IPC.ModelList, () => engine.listModels())

  // PRO: загружаем полный список моделей провайдера напрямую.
  const MODEL_LIST_URL: Partial<Record<ProviderId, string>> = {
    proxyapi: 'https://api.proxyapi.ru/v1/models',
    openrouter: 'https://openrouter.ai/api/v1/models',
    openai: 'https://api.openai.com/v1/models',
    groq: 'https://api.groq.com/openai/v1/models',
    cerebras: 'https://api.cerebras.ai/v1/models',
    opencode: 'https://opencode.ai/inference/v1/models'
  }
  ipcMain.handle(IPC.ModelsFetch, async (_e, provider: ProviderId, apiKey: string): Promise<ModelsFetchResult> => {
    const url = MODEL_LIST_URL[provider]
    if (!url) return { ok: false, models: [], error: 'Этот провайдер не отдаёт список моделей' }
    if (!apiKey && provider !== 'openrouter' && provider !== 'opencode') {
      return { ok: false, models: [], error: 'Укажите ключ провайдера' }
    }
    try {
      // OpenCode отдаёт публичный каталог без ключа; пустой или чужой Bearer
      // вызывает HTTP 401, поэтому заголовок добавляем только при реальном ключе.
      const headers: Record<string, string> = { Accept: 'application/json' }
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(20000)
      })
      if (!res.ok) return { ok: false, models: [], error: `HTTP ${res.status}` }
      const data = (await res.json()) as { data?: Array<{ id?: string; type?: string }> }
      const models = (data.data ?? [])
        .filter((m) => provider !== 'opencode' || m?.type === 'chat')
        .map((m) => provider === 'opencode' ? `opencode/${m?.id ?? ''}` : m?.id)
        .filter((id): id is string =>
          typeof id === 'string' && id.length > 0 &&
          (provider !== 'opencode' || id.startsWith('opencode/')))
        .sort()
      return { ok: true, models }
    } catch (err) {
      return { ok: false, models: [], error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.BalanceGet, async () => {
    const settings = await loadSettings()
    // Прямой баланс ProxyAPI видят: PRO-режим, суперадмин и пользователи без
    // аккаунта Milutti. Остальные видят баланс шлюза Milutti (с наценкой).
    const vipKey = (settings.apiKeys.proxyapi ?? '').trim()
    const superAdmin = isSuperAdminActive()
    const direct = settings.vipMode || superAdmin || !accountToken
    const key = direct ? vipKey : (accountToken || vipKey)
    if (!key) return {
      ok: false,
      error: direct
        ? 'Укажите ключ ProxyAPI в настройках PRO'
        : 'Войди в аккаунт Milutti'
    }
    try {
      const url = direct
        ? 'https://api.proxyapi.ru/proxyapi/balance'
        : `${GATEWAY_API_ROOT}/billing/balance`
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000)
      })
      const data = (await res.json().catch(() => null)) as {
        balance?: number
        budget?: { limit: number; used: number }
        detail?: string
        status?: string
      } | null
      if (!res.ok) return { ok: false, error: data?.detail ?? `HTTP ${res.status}` }
      if (typeof data?.balance === 'number') return { ok: true, balance: data.balance, budget: data.budget }
      if (!direct && data?.status === 'active') return { ok: true, balance: 0 }
      return { ok: false, error: 'Баланс недоступен' }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(
    IPC.SpeechTranscribe,
    async (_e, audio: { data: ArrayBuffer; mime: string }): Promise<{ text: string }> => {
      const s = await loadSettings()
      const candidates: Array<{ provider: ProviderId; baseUrl: string; model: string; token?: string }> = []
      if (accountToken) {
        candidates.push({ provider: 'proxyapi', baseUrl: GATEWAY_API_ROOT, model: 'openai/gpt-4o-mini-transcribe', token: accountToken })
      }
      candidates.push({ provider: 'groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo' })
      let lastError = ''
      for (const cand of candidates) {
        const key = cand.token || s.apiKeys[cand.provider] || (cand.provider === s.provider ? s.apiKey : '') || process.env[PROVIDER_INFO[cand.provider].envKey] || ''
        if (!key) continue
        const buf = Buffer.from(audio.data as unknown as ArrayBuffer)
        const form = new FormData()
        form.append('file', new Blob([buf], { type: audio.mime || 'audio/webm' }), 'audio.webm')
        form.append('model', cand.model)
        try {
          const res = await fetch(`${cand.baseUrl}/audio/transcriptions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: AbortSignal.timeout(60000)
          })
          if (!res.ok) {
            const detail = await res.text().catch(() => '')
            lastError = `speech transcription failed [${res.status}]: ${detail.slice(0, 300)}`
            continue
          }
          const json = (await res.json()) as { text?: string }
          return { text: (json.text ?? '').trim() }
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err)
        }
      }
      throw new Error(lastError || 'Нет ключа доступа — голосовой ввод недоступен')
    }
  )

  ipcMain.handle(
    IPC.MediaImageGenerate,
    async (_e, req: MediaImageRequest): Promise<MediaImageResult> => {
      const cfg = await loadSettings()
      const vip = cfg.vipMode
      const key = vip ? (cfg.apiKeys.proxyapi ?? '').trim() : accountToken
      if (!key) {
        return { ok: false, error: vip ? 'Укажите ключ ProxyAPI в настройках' : 'Войди в аккаунт Milutti' }
      }
      try {
        const res = await fetch(
          vip ? 'https://api.proxyapi.ru/v1/images/generations' : `${GATEWAY_API_ROOT}/images/generations`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify(req),
            signal: AbortSignal.timeout(180000)
          }
        )
        const data = (await res.json().catch(() => null)) as MediaImageResult | null
        if (!res.ok) return { ok: false, error: data?.error ?? `HTTP ${res.status}` }
        // PRO: провайдер отдаёт b64_json, а не data: URL — приводим к тому же виду.
        if (vip) {
          const raw = data as unknown as { data?: Array<{ b64_json?: string; url?: string }> }
          const images = (raw.data ?? [])
            .map((item) => item?.b64_json
              ? `data:image/png;base64,${item.b64_json}`
              : item?.url ?? '')
            .filter(Boolean)
          if (!images.length) return { ok: false, error: 'Провайдер не вернул изображения' }
          return { ok: true, images, model: req.model }
        }
        if (!data?.ok) return { ok: false, error: data?.error ?? 'Провайдер не вернул изображения' }
        return { ok: true, images: data.images ?? [], model: req.model }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(
    IPC.MediaVideoCreate,
    async (_e, req: MediaVideoRequest): Promise<MediaVideoTask> => {
      const cfg = await loadSettings()
      const vip = cfg.vipMode
      const key = vip ? (cfg.apiKeys.proxyapi ?? '').trim() : accountToken
      if (!key) {
        return { ok: false, error: vip ? 'Укажите ключ ProxyAPI в настройках' : 'Войди в аккаунт Milutti' }
      }
      try {
        let payload: unknown = req
        if (vip) {
          const p: Record<string, unknown> = {
            model: req.model,
            prompt: req.prompt
          }
          if (req.size) {
            if (/^\s*\d+\s*[x×]\s*\d+\s*$/i.test(req.size)) p.size = req.size.replace(/\s/g, '').replace('×', 'x')
            else p.resolution = req.size
          }
          if (req.aspectRatio) p.aspect_ratio = req.aspectRatio
          if (req.duration) p.seconds = Math.min(Math.max(req.duration || 4, 1), 20)
          if (req.generateAudio === false) p.generate_audio = false
          if (req.image?.startsWith('data:')) p.image = req.image.slice(req.image.indexOf(',') + 1)
          payload = p
        }
        const res = await fetch(vip ? 'https://api.proxyapi.ru/v1/videos' : `${GATEWAY_API_ROOT}/videos`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120000)
        })
        const data = (await res.json().catch(() => null)) as MediaVideoTask | null
        if (!res.ok) return { ok: false, error: data?.error ?? `HTTP ${res.status}` }
        if (vip) {
          const raw = data as unknown as { id?: string; task_id?: string; status?: string }
          return { ok: true, id: raw.id ?? raw.task_id, status: (raw.status as MediaVideoTask['status']) ?? 'queued' }
        }
        if (!data?.ok) return { ok: false, error: data?.error ?? 'Провайдер не вернул задачу' }
        return { ok: true, id: data.id ?? undefined, status: data.status ?? 'queued' }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(IPC.MediaVideoStatus, async (_e, id: string): Promise<MediaVideoTask> => {
    const cfg = await loadSettings()
    const vip = cfg.vipMode
    const key = vip ? (cfg.apiKeys.proxyapi ?? '').trim() : accountToken
    if (!key) return { ok: false, error: vip ? 'Укажите ключ ProxyAPI в настройках' : 'Войди в аккаунт Milutti' }
    try {
      const res = await fetch(
        vip ? `https://api.proxyapi.ru/v1/videos/${encodeURIComponent(id)}` : `${GATEWAY_API_ROOT}/videos/${encodeURIComponent(id)}`,
        { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(180000) }
      )
      const data = (await res.json().catch(() => null)) as MediaVideoTask | null
      if (!res.ok) return { ok: false, error: data?.error ?? `HTTP ${res.status}` }
      return { ok: true, id, status: data?.status, url: data?.url, error: data?.error }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // Медиа из чата сохраняем на диск: данные не должны жить только в памяти.
  ipcMain.handle(IPC.MediaSave, async (_e, req: MediaSaveRequest): Promise<MediaSaveResult> => {
    try {
      const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(req.dataUrl)
      if (!match) return { ok: false, error: 'Некорректные данные медиа' }
      const mime = match[1] ?? ''
      const ext = mime === 'image/png' ? 'png'
        : mime === 'image/jpeg' ? 'jpg'
          : mime === 'image/webp' ? 'webp'
            : mime === 'video/mp4' ? 'mp4' : 'bin'
      const path = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`
      await mkdir(mediaDir(req.projectPath), { recursive: true })
      await writeFile(mediaFile(path, req.projectPath), Buffer.from(match[2] ?? '', 'base64'))
      return { ok: true, path }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.MediaLoad, async (_e, req: MediaLoadRequest): Promise<string> => {
    const buffer = await readFile(mediaFile(req.path, req.projectPath))
    return `data:${mediaMime(req.path)};base64,${buffer.toString('base64')}`
  })

  /**
   * Все гарнитуры, установленные в системе. На Windows читаем реестр —
   * PowerShell/.NET не нужны, работает и в упакованном приложении.
   */
  ipcMain.handle(IPC.FontList, async (): Promise<string[]> => {
    if (process.platform !== 'win32') return FONT_OPTIONS.map((f) => f.value)
    const names = new Set<string>()
    // И системные (HKLM), и установленные пользователем (HKCU) гарнитуры.
    for (const root of ['HKLM', 'HKCU']) {
      let out = ''
      try {
        out = execFileSync(
          'reg',
          ['query', `${root}\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts`],
          { encoding: 'utf8', timeout: 8000 }
        )
      } catch {
        continue
      }
      for (const line of out.split(/\r?\n/)) {
        const match = /^\s*([^=]+?)\s+REG_SZ\s+(.+)$/.exec(line)
        if (!match) continue
        let name = (match[1] ?? '').replace(/\s*\((TrueType|OpenType|All res|.*?)\)\s*$/i, '').trim()
        // Снимаем стили («Bold Italic», «Light»…) до устойчивого результата.
        let prev = ''
        while (name !== prev) {
          prev = name
          name = name.replace(/\s+(Bold|Italic|Regular|Light|Medium|Semibold|Black|Book|Heavy|Thin|Narrow|Demibold)$/i, '').trim()
        }
        if (name) names.add(name)
      }
    }
    const list = [...names].sort((a, b) => a.localeCompare(b, 'ru'))
    return list.length > 0 ? list : FONT_OPTIONS.map((f) => f.value)
  })

  ipcMain.handle(IPC.FileLoad, async (_e, req: FileLoadRequest): Promise<MediaFetchResult> => {
    const file = req?.path?.trim() ?? ''
    if (!file) return { ok: false, error: 'Путь не указан' }
    try {
      const buffer = await readFile(file)
      if (buffer.length > 25 * 1024 * 1024) {
        return { ok: false, error: 'Файл слишком большой' }
      }
      const mime = mediaMime(file)
      if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
        return { ok: false, error: 'Это не картинка и не видео' }
      }
      return { ok: true, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /**
   * Рендерер по CSP не может грузить http(s)-картинки (img-src 'self' data: blob:),
   * поэтому ссылки скачиваются здесь и возвращаются data URL — так они
   * гарантированно показываются в ленте и сохраняются на диск.
   */
  ipcMain.handle(IPC.MediaFetch, async (_e, req: MediaFetchRequest): Promise<MediaFetchResult> => {
    const url = req?.url?.trim() ?? ''
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Некорректная ссылка' }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
      const mime = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
      if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
        return { ok: false, error: 'Ссылка не на картинку или видео' }
      }
      const buffer = Buffer.from(await res.arrayBuffer())
      if (buffer.length > 25 * 1024 * 1024) {
        return { ok: false, error: 'Файл слишком большой' }
      }
      return { ok: true, dataUrl: `data:${mime};base64,${buffer.toString('base64')}` }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // Сборка баннера: текст верстается кодом поверх фона от AI. Пересборка
  // с другими текстами не требует повторной генерации и не списывает деньги.
  ipcMain.handle(IPC.BannerCompose, async (_e, req: BannerConfig): Promise<BannerResult> => {
    try {
      const dir = bannerResourcesDir()
      const script = join(dir, 'banner.py')
      if (!existsSync(script)) {
        return { ok: false, error: 'Скрипт сборки баннера не найден. Перезапусти приложение.' }
      }
      const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(req.background)
      if (!match) return { ok: false, error: 'Некорректные данные фона' }
      const bgExt = match[1] === 'image/jpeg' ? 'jpg'
        : match[1] === 'image/webp' ? 'webp' : 'png'

      const jobId = `banner-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const tmp = join(tmpdir(), jobId)
      await mkdir(tmp, { recursive: true })
      try {
        const bgPath = join(tmp, `background.${bgExt}`)
        const outPath = join(tmp, 'out.png')
        const cfgPath = join(tmp, 'config.json')
        await writeFile(bgPath, Buffer.from(match[2] ?? '', 'base64'))
        await writeFile(cfgPath, JSON.stringify({
          background: bgPath,
          output: outPath,
          size: req.size,
          text: req.text,
          renderText: req.renderText,
          promo: req.promo,
          logo: req.logo,
          font: req.font,
          legalFont: req.legalFont,
          legal: req.legal,
          gold: req.gold,
          layout: req.layout
        }), 'utf8')

        const py = await findPython()
        await execFileAsync(py[0], [...py.slice(1), script, cfgPath], {
          timeout: 120000,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
        })

        const png = await readFile(outPath)
        const webp = await readFile(join(tmp, 'out.webp')).catch(() => null)
        const dims = parseBannerSize(req.size) ?? { width: 1920, height: 630 }
        return {
          ok: true,
          dataUrl: `data:image/png;base64,${png.toString('base64')}`,
          webpDataUrl: webp ? `data:image/webp;base64,${webp.toString('base64')}` : undefined,
          width: dims.width,
          height: dims.height
        }
      } finally {
        void rm(tmp, { recursive: true, force: true }).catch(() => {})
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: message.includes('stderr') ? `Ошибка сборки баннера: ${message}` : message }
    }
  })

  /** Наложение исходного фото товара на фон — товар не перерисовывается. */
  ipcMain.handle(IPC.BannerPlaceProduct, async (_e, req: BannerPlaceProductRequest): Promise<BannerResult> => {
    try {
      const dir = bannerResourcesDir()
      const script = join(dir, 'place_product.py')
      if (!existsSync(script)) {
        return { ok: false, error: 'Скрипт наложения товара не найден. Перезапусти приложение.' }
      }
      const toBase64 = (value: string, fallback: string): { ext: string; data: string } | null => {
        const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(value)
        if (!match) return null
        const mime = match[1] ?? ''
        return {
          ext: mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png',
          data: match[2] ?? fallback
        }
      }
      const bg = toBase64(req.background, '')
      const product = toBase64(req.product, '')
      if (!bg || !product) return { ok: false, error: 'Некорректные данные изображения' }

      const jobId = `product-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const tmp = join(tmpdir(), jobId)
      await mkdir(tmp, { recursive: true })
      try {
        const bgPath = join(tmp, `background.${bg.ext}`)
        const productPath = join(tmp, `product.${product.ext}`)
        const outPath = join(tmp, 'out.png')
        const cfgPath = join(tmp, 'config.json')
        await writeFile(bgPath, Buffer.from(bg.data, 'base64'))
        await writeFile(productPath, Buffer.from(product.data, 'base64'))
        await writeFile(cfgPath, JSON.stringify({
          background: bgPath,
          product: productPath,
          output: outPath,
          size: req.size,
          productHeight: req.productHeight,
          centerX: req.centerX,
          centerY: req.centerY
        }), 'utf8')

        const py = await findPython()
        await execFileAsync(py[0], [...py.slice(1), script, cfgPath], {
          timeout: 120000,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
        })

        const png = await readFile(outPath)
        const webp = await readFile(join(tmp, 'out.webp')).catch(() => null)
        const dims = parseBannerSize(req.size) ?? { width: 1920, height: 630 }
        return {
          ok: true,
          dataUrl: `data:image/png;base64,${png.toString('base64')}`,
          webpDataUrl: webp ? `data:image/webp;base64,${webp.toString('base64')}` : undefined,
          width: dims.width,
          height: dims.height
        }
      } finally {
        void rm(tmp, { recursive: true, force: true }).catch(() => {})
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: `Ошибка наложения товара: ${message}` }
    }
  })

  /**
   * Вырезка товара в RGBA — бесплатный локальный шаг перед режимом
   * «вписать в фон»: модель получает чистое украшение как reference.
   */
  ipcMain.handle(IPC.BannerCutProduct, async (_e, req: BannerCutProductRequest): Promise<BannerResult> => {
    let tmp = ''
    try {
      const script = join(bannerResourcesDir(), 'cut_product.py')
      if (!existsSync(script)) {
        return { ok: false, error: 'Скрипт вырезки товара не найден. Перезапусти приложение.' }
      }
      const match = /^data:[^;,]+;base64,([\s\S]+)$/.exec(req.product)
      if (!match) return { ok: false, error: 'Некорректные данные фото товара' }

      const jobId = `cut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      tmp = join(tmpdir(), jobId)
      await mkdir(tmp, { recursive: true })
      const productPath = join(tmp, 'product.png')
      const outPath = join(tmp, 'cut.png')
      const cfgPath = join(tmp, 'config.json')
      await writeFile(productPath, Buffer.from(match[1] ?? '', 'base64'))
      await writeFile(cfgPath, JSON.stringify({ product: productPath, output: outPath }), 'utf8')
      const py = await findPython()
      await execFileAsync(py[0], [...py.slice(1), script, cfgPath], {
        timeout: 120000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
      })
      const png = await readFile(outPath)
      return { ok: true, dataUrl: `data:image/png;base64,${png.toString('base64')}` }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: `Ошибка вырезки товара: ${message}` }
    } finally {
      if (tmp) void rm(tmp, { recursive: true, force: true }).catch(() => {})
    }
  })

  /**
   * Inpainting: модель перерисовывает ткань вокруг товара, исходные пиксели
   * товара вклеиваются поверх. В массовой сборке вызов идёт через шлюз
   * (списание с баланса), в PRO — напрямую по ключу ProxyAPI.
   */
  ipcMain.handle(IPC.BannerInpaint, async (_e, req: BannerInpaintRequest): Promise<BannerResult> => {
    const decode = (value: string): Buffer | null => {
      const match = /^data:[^;,]+;base64,([\s\S]+)$/.exec(value)
      return match ? Buffer.from(match[1] ?? '', 'base64') : null
    }
    let tmp = ''
    try {
      const cfg = await loadSettings()
      const vip = cfg.vipMode
      const key = vip ? (cfg.apiKeys.proxyapi ?? '').trim() : accountToken
      if (!key) {
        return {
          ok: false,
          error: vip ? 'Укажите ключ ProxyAPI в настройках' : 'Войди в аккаунт Milutti'
        }
      }
      const bgBytes = decode(req.background)
      const productBytes = decode(req.product)
      if (!bgBytes || !productBytes) return { ok: false, error: 'Некорректные данные изображения' }
      if (!req.prompt?.trim()) return { ok: false, error: 'Нет описания для редактирования' }

      const script = join(bannerResourcesDir(), 'inpaint.py')
      if (!existsSync(script)) {
        return { ok: false, error: 'Скрипт inpainting не найден. Перезапусти приложение.' }
      }

      const jobId = `inpaint-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      tmp = join(tmpdir(), jobId)
      await mkdir(tmp, { recursive: true })
      const bgPath = join(tmp, 'background.png')
      const productPath = join(tmp, 'product.png')
      const inputPath = join(tmp, 'input.png')
      const maskPath = join(tmp, 'mask.png')
      const editedPath = join(tmp, 'edited.png')
      const outPath = join(tmp, 'out.png')
      const prepareCfg = join(tmp, 'prepare.json')
      const finishCfg = join(tmp, 'finish.json')
      await writeFile(bgPath, bgBytes)
      await writeFile(productPath, productBytes)
      await writeFile(prepareCfg, JSON.stringify({
        background: bgPath,
        product: productPath,
        image: inputPath,
        mask: maskPath,
        size: req.size,
        productHeight: req.productHeight,
        centerX: req.centerX,
        centerY: req.centerY
      }), 'utf8')

      const py = await findPython()
      const pyRun = (args: string[]): Promise<unknown> => execFileAsync(py[0], [...py.slice(1), ...args], {
        timeout: 120000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
      })
      await pyRun([script, 'prepare', prepareCfg])

      const inputBytes = await readFile(inputPath)
      const maskBytes = await readFile(maskPath)
      const workSize = bannerEditSize(req.size)
      const resultUrls: string[] = []

      if (vip) {
        const form = new FormData()
        form.set('model', BANNER_INPAINT_MODEL)
        form.set('prompt', req.prompt)
        form.set('image', new Blob([inputBytes], { type: 'image/png' }), 'image.png')
        form.set('mask', new Blob([maskBytes], { type: 'image/png' }), 'mask.png')
        form.set('size', workSize)
        form.set('n', '1')
        const res = await fetch('https://api.proxyapi.ru/v1/images/edits', {
          method: 'POST',
          headers: { authorization: `Bearer ${key}` },
          body: form,
          signal: AbortSignal.timeout(240000)
        })
        const raw = await res.text()
        if (!res.ok) {
          let detail = raw.slice(0, 300)
          try {
            const parsed = JSON.parse(raw) as { detail?: string; error?: string }
            detail = parsed.detail ?? parsed.error ?? detail
          } catch { /* провайдер вернул не JSON */ }
          return { ok: false, error: `Провайдер отказал: ${detail}` }
        }
        const parsed = JSON.parse(raw) as {
          data?: Array<{ b64_json?: string; url?: string }>
        }
        for (const item of parsed.data ?? []) {
          if (item?.b64_json) {
            resultUrls.push(`data:image/png;base64,${item.b64_json}`)
          } else if (item?.url) {
            try {
              const downloaded = await fetch(item.url, { signal: AbortSignal.timeout(60000) })
              if (downloaded.ok) {
                const bytes = Buffer.from(await downloaded.arrayBuffer())
                const mime = downloaded.headers.get('content-type') ?? 'image/png'
                resultUrls.push(`data:${mime};base64,${bytes.toString('base64')}`)
              }
            } catch { /* пропускаем недоступную ссылку */ }
          }
        }
      } else {
        const res = await fetch(`${GATEWAY_API_ROOT}/images/edits`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: BANNER_INPAINT_MODEL,
            prompt: req.prompt,
            image: `data:image/png;base64,${inputBytes.toString('base64')}`,
            mask: `data:image/png;base64,${maskBytes.toString('base64')}`,
            size: workSize,
            n: 1
          }),
          signal: AbortSignal.timeout(240000)
        })
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          images?: string[]
          error?: string
        } | null
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error ?? `HTTP ${res.status}` }
        }
        resultUrls.push(...(data.images ?? []))
      }
      if (!resultUrls.length) return { ok: false, error: 'Провайдер не вернул изображение' }

      const editedBytes = decode(resultUrls[0] ?? '')
      if (!editedBytes) return { ok: false, error: 'Некорректный ответ провайдера' }
      await writeFile(editedPath, editedBytes)
      await writeFile(finishCfg, JSON.stringify({
        edited: editedPath,
        product: productPath,
        output: outPath,
        size: req.size,
        productHeight: req.productHeight,
        centerX: req.centerX,
        centerY: req.centerY
      }), 'utf8')
      await pyRun([script, 'finish', finishCfg])

      const png = await readFile(outPath)
      const webp = await readFile(join(tmp, 'out.webp')).catch(() => null)
      const dims = parseBannerSize(req.size) ?? { width: 1920, height: 630 }
      return {
        ok: true,
        dataUrl: `data:image/png;base64,${png.toString('base64')}`,
        webpDataUrl: webp ? `data:image/webp;base64,${webp.toString('base64')}` : undefined,
        width: dims.width,
        height: dims.height
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: `Ошибка inpainting: ${message}` }
    } finally {
      if (tmp) void rm(tmp, { recursive: true, force: true }).catch(() => {})
    }
  })

  ipcMain.handle(IPC.ProjectList, () => loadProjects())
  ipcMain.handle(IPC.ProjectAdd, () => addProject())
  ipcMain.handle(IPC.ProjectRemove, (_e, id: string) => removeProject(id))
  ipcMain.handle(IPC.ProjectRename, (_e, id: string, name: string) => renameProject(id, name))

  ipcMain.handle(IPC.ThemeSet, (_e, mode: ThemeMode) => {
    setTheme(mode)
    buildMenu()
  })

  ipcMain.handle(IPC.SettingsGet, () => loadSettings())
  ipcMain.handle(IPC.SettingsSave, async (_e, next: AppSettings): Promise<SettingsSaveResult> => {
    try {
      const prev = await loadSettings()
      const saved = await saveSettings(next)
      if (saved.launchOnStartup !== prev.launchOnStartup) {
        applyLaunchOnStartup(saved.launchOnStartup)
      }
      const modeOnlyChanged =
        (prev.billing !== saved.billing ||
          prev.automation !== saved.automation ||
          prev.accentColor !== saved.accentColor) &&
        prev.provider === saved.provider &&
        prev.model === saved.model &&
        JSON.stringify(prev.apiKeys) === JSON.stringify(saved.apiKeys)
      applyFallbackChain(saved)
      if (modeOnlyChanged) {
        return { ok: true, settings: saved, engineRestarted: false }
      }
      const wasRunning = engine.state() === 'running' || engine.state() === 'starting'
      if (wasRunning) {
        await engine.stop()
      }
      if (wasRunning) {
        try {
          const opts = engineOptionsFromSettings(saved)
          rememberEngineOptions(opts)
          await engine.start(opts)
          applyFallbackChain(saved)
          restartAttempts = 0
        } catch (err) {
          console.error('[engine] restart after settings save failed:', err)
          return {
            ok: true,
            settings: saved,
            engineRestarted: false,
            error: err instanceof Error ? err.message : String(err)
          }
        }
      }
      return { ok: true, settings: saved, engineRestarted: wasRunning }
    } catch (err) {
      return {
        ok: false,
        settings: await loadSettings(),
        engineRestarted: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle(IPC.UpdateCheck, () => checkForUpdates())
  ipcMain.handle(IPC.UpdateDownload, () => downloadUpdate())
  ipcMain.handle(IPC.UpdateInstall, () => installUpdate())

  ipcMain.handle(IPC.BrowserShow, (e, bounds: BrowserBounds) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return
    const view = ensureBrowserView(win)
    browserRect = bounds
    applyBrowserBounds()
    view.setVisible(true)
    emitBrowserState()
  })
  ipcMain.handle(IPC.BrowserHide, () => {
    browserView?.setVisible(false)
  })
  ipcMain.handle(IPC.BrowserBounds, (_e, bounds: BrowserBounds) => {
    browserRect = bounds
    applyBrowserBounds()
  })
  ipcMain.handle(IPC.BrowserNavigate, (e, url: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return
    const view = ensureBrowserView(win)
    const target = normalizeBrowserUrl(url)
    if (!target) return
    browserUrl = target
    browserLoading = true
    emitBrowserState()
    try {
      void view.webContents.loadURL(target).catch((err) => {
        console.error('[browser] load failed:', err)
        browserLoading = false
        browserUrl = view.webContents.getURL() || target
        emitBrowserState()
      })
    } catch (err) {
      browserLoading = false
      emitBrowserState()
      throw err
    }
  })
  ipcMain.handle(IPC.BrowserBack, () => {
    const h = browserView?.webContents.navigationHistory
    if (h?.canGoBack()) h.goBack()
  })
  ipcMain.handle(IPC.BrowserForward, () => {
    const h = browserView?.webContents.navigationHistory
    if (h?.canGoForward()) h.goForward()
  })
  ipcMain.handle(IPC.BrowserReload, () => {
    browserView?.webContents.reload()
  })

  // Скрытый доступ суперадмина: включается локальным файлом-маркером в каталоге данных.
  ipcMain.handle(IPC.AdminStatus, () => isSuperAdminActive())
  // Резервный звук на случай, если Web Audio в рендерере недоступен.
  ipcMain.handle(IPC.SoundPlay, () => shell.beep())

  // Явное копирование выделенного текста: на macOS системный ⌘C в ленте
  // чата иногда не доходит до буфера, поэтому пишем через Electron напрямую.
  ipcMain.handle(IPC.ClipboardWrite, (_e, text: string) => {
    clipboard.writeText(typeof text === 'string' ? text : '')
  })

  // Аккаунт Milutti: вход по коду, токен в системном хранилище.
  let lastAccountState = account.accountStatus().state
  account.onAccountEvent((event) => {
    if (event.type === 'status') {
      const previous = lastAccountState
      lastAccountState = event.status.state
      accountToken = event.status.state === 'signed-in' ? (account.tokenSync() ?? '') : ''
      if (previous !== event.status.state) {
        void (async () => {
          try {
            const wasRunning = engine.state() === 'running' || engine.state() === 'starting'
            if (!wasRunning) return
            const s = await loadSettings()
            if (s.billing !== 'paid') return
            await engine.stop()
            const opts = engineOptionsFromSettings(s)
            rememberEngineOptions(opts)
            await engine.start(opts)
            applyFallbackChain(s)
            restartAttempts = 0
          } catch (err) {
            console.error('[engine] restart on account change failed:', err)
          }
        })()
      }
    }
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.AccountEvents, event)
    }
  })
  ipcMain.handle(IPC.AccountStatus, () => account.accountStatus())
  ipcMain.handle(IPC.AccountLoginStart, () => account.loginStart())
  ipcMain.handle(IPC.AccountLoginCancel, () => account.loginCancel())
  ipcMain.handle(IPC.AccountLogout, () => account.logout())
  ipcMain.handle(IPC.AccountOpenUrl, (_e, url: string) => {
    let parsed: URL
    try {
      parsed = new URL(String(url))
    } catch {
      throw new Error('Некорректная ссылка')
    }
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      throw new Error('Разрешены только ссылки http/https')
    }
    return shell.openExternal(parsed.toString())
  })
  ipcMain.handle(IPC.PlanGet, () => account.planGet())
  ipcMain.handle(IPC.BillingHistory, () => account.billingHistory())

  ipcMain.handle(IPC.QuestionReply, (_e, id: string, answers: string[][]) =>
    engine.questionReply(id, answers)
  )
  ipcMain.handle(IPC.QuestionReject, (_e, id: string) => engine.questionReject(id))

  engine.onEvent((event) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SessionEvents, event)
      if (event.type === 'question' || event.type === 'question-resolved') {
        const payload: QuestionEvent =
          event.type === 'question'
            ? { type: 'request', request: event.request }
            : { type: 'resolved', id: event.id }
        win.webContents.send(IPC.QuestionEvents, payload)
      }
    }
  })

  await account.restoreAccount()
  accountToken = account.tokenSync() ?? ''
  const bootSettings = await loadSettings()
  applyLaunchOnStartup(bootSettings.launchOnStartup)
  const bootOptions = engineOptionsFromSettings(bootSettings)
  rememberEngineOptions(bootOptions)
  void engine.start(bootOptions).then(
    (handle) => {
      console.log(`[engine] auto-started on port ${handle.port}`)
      applyFallbackChain(bootSettings)
      if (bootSettings.vipMode && bootSettings.provider === 'opencode' &&
          isFreeModel('opencode', bootSettings.model)) {
        void migratePaidSessionsToFree(bootSettings.model)
      }
      restartAttempts = 0
    },
    (err) => {
      console.error('[engine] auto-start failed:', err)
    }
  )

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', async (e) => {
  isQuitting = true
  browserBridge?.close()
  stopAccountServer()
  if (restartTimer) clearTimeout(restartTimer)
  if (engine.state() === 'running' || engine.state() === 'starting') {
    e.preventDefault()
    try {
      await engine.stop()
    } finally {
      app.quit()
    }
  }
})
