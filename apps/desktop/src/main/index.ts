import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'fs/promises'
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
  type SettingsSaveResult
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
    projectsCache = Array.isArray(parsed.projects) ? parsed.projects : []
  } catch {
    projectsCache = []
  }
  return projectsCache
}

async function saveProjects(list: ProjectInfo[]): Promise<void> {
  projectsCache = list
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(projectsFile(), JSON.stringify({ projects: list }, null, 2), 'utf8')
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
        /* best effort per file */
      }
    }
  } catch {
    /* legacy dir unreadable — nothing to migrate */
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
  const provider: ProviderId =
    raw?.provider && raw.provider in PROVIDER_INFO ? raw.provider : DEFAULT_SETTINGS.provider
  const meta = PROVIDER_INFO[provider]
  const rawMode = (raw as { mode?: string } | undefined)?.mode
  let billing: BillingMode
  let automation: AutomationMode
  if (
    (raw?.billing === 'paid' || raw?.billing === 'free') &&
    (raw?.automation === 'auto' || raw?.automation === 'manual')
  ) {
    billing = raw.billing
    automation = raw.automation
  } else if (rawMode === 'advanced') {
    billing = 'paid'
    automation = 'manual'
  } else if (rawMode === 'standard') {
    billing = 'free'
    automation = 'manual'
  } else if (rawMode === 'auto') {
    billing = provider === 'proxyapi' || provider === 'openai' ? 'paid' : 'free'
    automation = 'auto'
  } else {
    billing = DEFAULT_SETTINGS.billing
    automation = DEFAULT_SETTINGS.automation
  }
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
    typeof raw?.model === 'string' && raw.model.trim()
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
    settingsCache = normalizeSettings(JSON.parse(raw) as Partial<AppSettings>)
  } catch {
    settingsCache = normalizeSettings(undefined)
  }
  return settingsCache
}

async function saveSettings(next: AppSettings): Promise<AppSettings> {
  const prev = await loadSettings()
  const incoming: AppSettings = { ...next, apiKeys: { ...prev.apiKeys, ...next.apiKeys } }
  const normalized = normalizeSettings(incoming)
  settingsCache = normalized
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(settingsFile(), JSON.stringify(normalized, null, 2), 'utf8')
  return normalized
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
}

async function removeProject(id: string): Promise<void> {
  const list = await loadProjects()
  await saveProjects(list.filter((p) => p.id !== id))
}

async function renameProject(id: string, name: string): Promise<ProjectInfo | null> {
  const list = await loadProjects()
  const target = list.find((p) => p.id === id)
  if (!target) return null
  const updated = { ...target, name }
  await saveProjects(list.map((p) => (p.id === id ? updated : p)))
  return updated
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

  win.once('ready-to-show', () => {
    if (!startHidden) win.show()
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
      await engine.start(engineOptionsFromSettings(s))
      applyFallbackChain(s)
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
          await engine.start(engineOptionsFromSettings(saved))
          applyFallbackChain(saved)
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

  engine.onEvent((event) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(IPC.SessionEvents, event)
    }
  })

  const bootSettings = await loadSettings()
  applyLaunchOnStartup(bootSettings.launchOnStartup)
  void engine.start(engineOptionsFromSettings(bootSettings)).then(
    (handle) => {
      console.log(`[engine] auto-started on port ${handle.port}`)
      applyFallbackChain(bootSettings)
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
  if (engine.state() === 'running' || engine.state() === 'starting') {
    e.preventDefault()
    try {
      await engine.stop()
    } finally {
      app.quit()
    }
  }
})
