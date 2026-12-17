import { app, BrowserWindow, dialog, ipcMain, Menu, shell, WebContentsView } from 'electron'
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import { basename, join } from 'path'
import {
  IPC,
  DEFAULT_SETTINGS,
  FALLBACK_CHAIN,
  PROVIDER_INFO,
  buildFallbackChain,
  type AppSettings,
  type AutomationMode,
  type BillingMode,
  type ModelInfo,
  type ProjectInfo,
  type ProviderId,
  type SettingsSaveResult,
  type BrowserBounds,
  type BrowserState,
  normalizeBrowserUrl,
  readVersioned,
  PERSISTENCE_SCHEMA_VERSION
} from '@milutti/shared'
import { OpencodeEngine, parseModelRef } from '@milutti/engine'
import { checkForUpdates, downloadUpdate, initUpdater, installUpdate } from './updater'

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

function normalizeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  const parsedProvider: ProviderId =
    raw?.provider && raw.provider in PROVIDER_INFO ? raw.provider : DEFAULT_SETTINGS.provider
  const rawMode = (raw as { mode?: string } | undefined)?.mode
  let billing: BillingMode
  if (raw?.billing === 'paid' || raw?.billing === 'free') {
    billing = raw.billing
  } else if (rawMode === 'advanced') {
    billing = 'paid'
  } else if (rawMode === 'standard') {
    billing = 'free'
  } else if (rawMode === 'auto') {
    billing = parsedProvider === 'proxyapi' ? 'paid' : 'free'
  } else {
    billing = DEFAULT_SETTINGS.billing
  }
  // Ручного выбора моделей больше нет: бесплатные модели переключаются сами.
  const automation: AutomationMode = 'auto'
  // Платный режим работает только на hy4-flash через ProxyAPI, выбор модели недоступен.
  const provider: ProviderId = billing === 'paid' ? 'proxyapi' : parsedProvider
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
  const model =
    billing === 'paid'
      ? PROVIDER_INFO.proxyapi.chainModel ?? PROVIDER_INFO.proxyapi.models[0]
      : typeof raw?.model === 'string' && raw.model.trim()
        ? raw.model.trim()
        : meta.models[0] ?? DEFAULT_SETTINGS.model
  const proxyUrl = typeof raw?.proxyUrl === 'string' ? raw.proxyUrl.trim() : ''
  const launchOnStartup = raw?.launchOnStartup === true
  const accentColor = normalizeAccentColor(raw?.accentColor)
  const activeKey = storedKeys[provider] ?? ''
  const needKey = meta.envKey !== ''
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
      apiKeys: storedKeys
    }
  }
  return { provider, apiKey: activeKey, model, proxyUrl, billing, automation, launchOnStartup, accentColor, apiKeys: storedKeys }
}

function applyLaunchOnStartup(enabled: boolean): void {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: ['--hidden']
  })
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
  const opts: Parameters<OpencodeEngine['start']>[0] = { cwd: process.cwd() }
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
      models: info.models
    })
  }
  push(s.provider, s.apiKey || s.apiKeys[s.provider] || '')
  for (const id of FALLBACK_CHAIN) {
    push(id, s.apiKeys[id] ?? '')
  }
  if (providers.length === 0 && meta.envKey && process.env[meta.envKey]) {
    push(s.provider, process.env[meta.envKey] as string)
  }
  if (providers.length > 0) {
    opts.providers = providers
    opts.defaultModel = s.model || meta.models[0]
  }
  if (s.proxyUrl) {
    opts.proxyUrl = s.proxyUrl
  } else if (process.env.MILUTTI_PROXY_URL) {
    opts.proxyUrl = process.env.MILUTTI_PROXY_URL
  }
  return opts
}

function applyFallbackChain(s: AppSettings): void {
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

// ── Встроенный браузер (нативный WebContentsView поверх области контента) ──
let browserView: WebContentsView | null = null
let browserUrl = ''
let browserTitle = 'Браузер'
let browserLoading = false
let browserRect: BrowserBounds = { x: 0, y: 0, width: 0, height: 0 }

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
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  browserView = view
  win.contentView.addChildView(view)
  view.setVisible(false)

  const wc = view.webContents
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
    callback(permission === 'media')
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
    (_e, sessionId: string, content: string, files?: Array<{ uri: string; name?: string }>) =>
      engine.sendMessage(sessionId, content, files)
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
  ipcMain.handle(IPC.SessionFallbackSet, (_e, chain: string[]) => {
    engine.setFallbackChain(Array.isArray(chain) ? chain : [], chain.length > 0)
  })
  ipcMain.handle(IPC.ModelList, () => engine.listModels())
  ipcMain.handle(IPC.BalanceGet, async () => {
    const key = ((await loadSettings()).apiKeys.proxyapi ?? '').trim()
    if (!key) return { ok: false, error: 'Нет ключа ProxyAPI' }
    try {
      const res = await fetch('https://api.proxyapi.ru/proxyapi/balance', {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000)
      })
      const data = (await res.json().catch(() => null)) as {
        balance?: number
        budget?: { limit: number; used: number }
        detail?: string
      } | null
      if (!res.ok || typeof data?.balance !== 'number') {
        return { ok: false, error: data?.detail ?? `HTTP ${res.status}` }
      }
      return { ok: true, balance: data.balance, budget: data.budget }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(
    IPC.SpeechTranscribe,
    async (_e, audio: { data: ArrayBuffer; mime: string }): Promise<{ text: string }> => {
      const s = await loadSettings()
      const candidates: Array<{ provider: ProviderId; baseUrl: string; model: string }> = [
        { provider: 'groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo' }
      ]
      for (const cand of candidates) {
        const key = s.apiKeys[cand.provider] || (cand.provider === s.provider ? s.apiKey : '') || process.env[PROVIDER_INFO[cand.provider].envKey] || ''
        if (!key) continue
        const buf = Buffer.from(audio.data as unknown as ArrayBuffer)
        const form = new FormData()
        form.append('file', new Blob([buf], { type: audio.mime || 'audio/webm' }), 'audio.webm')
        form.append('model', cand.model)
        const res = await fetch(`${cand.baseUrl}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}` },
          body: form,
          signal: AbortSignal.timeout(60000)
        })
        if (!res.ok) {
          const detail = await res.text().catch(() => '')
          throw new Error(`speech transcription failed [${res.status}]: ${detail.slice(0, 300)}`)
        }
        const json = (await res.json()) as { text?: string }
        return { text: (json.text ?? '').trim() }
      }
      throw new Error('Нет ключа Groq — голосовой ввод недоступен')
    }
  )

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
  ipcMain.handle(IPC.AdminStatus, () =>
    process.env.MILUTTI_SUPER_ADMIN === '1' ||
    existsSync(join(app.getPath('userData'), 'super-admin'))
  )
  // Резервный звук на случай, если Web Audio в рендерере недоступен.
  ipcMain.handle(IPC.SoundPlay, () => shell.beep())

  engine.onEvent((event) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SessionEvents, event)
    }
  })

  const bootSettings = await loadSettings()
  applyLaunchOnStartup(bootSettings.launchOnStartup)
  const bootOptions = engineOptionsFromSettings(bootSettings)
  rememberEngineOptions(bootOptions)
  void engine.start(bootOptions).then(
    (handle) => {
      console.log(`[engine] auto-started on port ${handle.port}`)
      applyFallbackChain(bootSettings)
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
